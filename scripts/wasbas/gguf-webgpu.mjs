// Hooks for the pinned wllama_js section. Only the private WebGPU worker calls these.
// Keep the original WASM bytes, browser prototypes and CPU worker intact.
export const gpuHooks = [
  ['pipeline.getBindGroupLayout(groupIndex)', 'wbGPU.layout(pipeline,groupIndex)'],
  ['device.createBindGroup(desc)', 'wbGPU.bind(device,desc)'],
  ['device.createBuffer(desc)', 'wbGPU.buffer(device,desc)'],
  ['queue.writeBuffer(buffer,bufferOffset,subarray,0,size)', 'wbGPU.write(queue,buffer,bufferOffset,subarray,size)'],
  ['queue.submit(cmds)', 'wbGPU.submit(queue,cmds)'],
  ['queue.onSubmittedWorkDone()', 'wbGPU.wait(queue)'],
  ['device.createCommandEncoder(desc)', 'wbGPU.encoder(device,desc)'],
  ['commandEncoder.beginComputePass(desc)', 'wbGPU.begin(commandEncoder,desc)'],
  ['commandEncoder.copyBufferToBuffer(src,srcOffset,dst,dstOffset,size)', 'wbGPU.copy(commandEncoder,src,srcOffset,dst,dstOffset,size)'],
  ['commandEncoder.finish()', 'wbGPU.finish(commandEncoder)'],
  ['buffer.mapAsync(mode,offset,size)', 'wbGPU.map(buffer,mode,offset,size)'],
  ['buffer.getMappedRange(offset,size)', 'wbGPU.mapped(buffer).getMappedRange(offset,size)'],
  ['buffer.unmap()', 'wbGPU.unmap(buffer)'],
  ['buffer.destroy()', 'wbGPU.destroy(buffer)'],
];

// Serialized into the worker by build-wasbas-vendor.mjs. All state belongs to one model.
export function createGPUCommands() {
  const layouts = new WeakMap(), groups = [];
  let cursor = 0;

  // The graph usually repeats at the next token. Position is a lookup hint only.
  // Compare actual objects, not reusable WASM handles, and bypass non-buffer bindings.
  function matches(a, b) {
    if (a.layout !== b.layout || a.entries.length !== b.entries.length) return false;
    for (let i = 0; i < a.entries.length; i++) {
      const x = a.entries[i], y = b.entries[i];
      if (x.binding !== y.binding || !x.resource.buffer || x.resource.buffer !== y.resource.buffer ||
          x.resource.offset !== y.resource.offset || x.resource.size !== y.resource.size) return false;
    }
    return true;
  }

  // ggml fills many small, aligned parameter slots before each submit. Mirror only fresh
  // UNIFORM | COPY_DST buffers. A GPU copy into one invalidates its mirror permanently.
  const mirrors = new WeakMap();
  let pending;
  function flush() {
    if (!pending) return;
    const { queue, buffer, bytes, start, end } = pending;
    pending = null;
    queue.writeBuffer(buffer, start, bytes, start, end - start);
  }

  // A decode step normally ends with a fence followed by a single copy and a read map.
  // Start an independent read of the previous range at the fence. Still submit the real
  // copy and wait for the real fence. Only use the early result for the exact same
  // copy-only submission and map, with no intervening commands or queue writes.
  let recording, submitted, plan, early, scratch, mappedFor;
  function discard() {
    if (early) scratch.unmap();
    early = null;
  }
  function prefetch(queue) {
    const { device, src, offset, size } = plan;
    if (device.queue !== queue || !(src.usage & GPUBufferUsage.COPY_SRC)) return;
    if (!scratch || scratch.size !== size) {
      scratch?.destroy();
      scratch = device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    }
    const encoder = device.createCommandEncoder();
    encoder.copyBufferToBuffer(src, offset, scratch, 0, size);
    queue.submit([encoder.finish()]);
    early = scratch.mapAsync(GPUMapMode.READ, 0, size).then(() => true, () => false);
  }

  return {
    layout(pipeline, index) {
      if (index !== 0) return pipeline.getBindGroupLayout(index);
      let layout = layouts.get(pipeline);
      if (!layout) {
        layout = pipeline.getBindGroupLayout(index);
        layouts.set(pipeline, layout);
      }
      return layout;
    },
    bind(device, desc) {
      if (cursor >= 2048) return device.createBindGroup(desc);
      const slot = cursor++, old = groups[slot];
      if (old && old.device === device && matches(old.desc, desc)) return old.group;
      const group = device.createBindGroup(desc);
      groups[slot] = { device, desc, group };
      return group;
    },
    buffer(device, desc) {
      const buffer = device.createBuffer(desc);
      if (!desc.mappedAtCreation && desc.size <= 65536 &&
          desc.usage === (GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST)) {
        mirrors.set(buffer, new Uint8Array(desc.size));
      }
      return buffer;
    },
    write(queue, buffer, offset, data, size) {
      discard();
      submitted = null;
      const bytes = mirrors.get(buffer);
      if (!bytes || size !== data.byteLength || !size || offset < 0 ||
          offset + size > bytes.length || (offset | size) & 3) {
        flush();
        mirrors.delete(buffer);
        return queue.writeBuffer(buffer, offset, data, 0, size);
      }
      if (pending && (pending.buffer !== buffer || pending.queue !== queue)) flush();
      bytes.set(data, offset);
      if (!pending) pending = { queue, buffer, bytes, start: offset, end: offset + size };
      else {
        pending.start = Math.min(pending.start, offset);
        pending.end = Math.max(pending.end, offset + size);
      }
    },
    encoder(device, desc) {
      const encoder = device.createCommandEncoder(desc);
      if (recording || submitted) discard();
      recording = { device, encoder };
      return encoder;
    },
    begin(encoder, desc) {
      recording = null;
      discard();
      return encoder.beginComputePass(desc);
    },
    copy(encoder, src, offset, dst, start, size) {
      if (mirrors.has(dst)) {
        flush();
        mirrors.delete(dst);
      }
      if (recording?.encoder === encoder && !recording.src && start === 0 &&
          dst.usage === (GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST) &&
          size >= 32768 && size <= 1048576 && size <= dst.size &&
          offset >= 0 && offset + size <= src.size && !((offset | size) & 3)) {
        Object.assign(recording, { src, offset, dst, size });
      } else {
        recording = null;
        discard();
      }
      encoder.copyBufferToBuffer(src, offset, dst, start, size);
    },
    finish(encoder) {
      const command = encoder.finish();
      if (recording?.encoder === encoder && recording.src) recording.command = command;
      else recording = null;
      return command;
    },
    submit(queue, commands) {
      flush();
      if (submitted) discard();
      submitted = commands.length === 1 && recording?.command === commands[0] ? recording : null;
      recording = null;
      if (early && (!submitted || submitted.device !== plan.device || submitted.src !== plan.src ||
          submitted.offset !== plan.offset || submitted.dst !== plan.dst || submitted.size !== plan.size ||
          queue !== plan.device.queue)) discard();
      queue.submit(commands);
    },
    wait(queue) {
      flush();
      discard();
      submitted = recording = null;
      if (plan && !mappedFor) {
        try { prefetch(queue); } catch { plan = null; }
      }
      return queue.onSubmittedWorkDone();
    },
    async map(buffer, mode, offset, size) {
      cursor = 0;
      flush();
      plan = submitted?.dst === buffer && mode === GPUMapMode.READ && offset === 0 &&
        size === submitted.size ? submitted : null;
      submitted = null;
      const attempt = early;
      if (attempt && plan && await attempt && attempt === early) {
        early = null;
        mappedFor = buffer;
        return;
      }
      discard();
      return buffer.mapAsync(mode, offset, size);
    },
    mapped(buffer) { return mappedFor === buffer ? scratch : buffer; },
    unmap(buffer) {
      if (mappedFor !== buffer) return buffer.unmap();
      mappedFor = null;
      scratch.unmap();
    },
    destroy(buffer) {
      flush();
      discard();
      if (buffer === mappedFor) this.unmap(buffer);
      if (buffer === plan?.src || buffer === plan?.dst) {
        plan = null;
        if (!mappedFor) {
          scratch?.destroy();
          scratch = null;
        }
      }
      submitted = recording = null;
      groups.length = cursor = 0;
      mirrors.delete(buffer);
      buffer.destroy();
    },
  };
}
