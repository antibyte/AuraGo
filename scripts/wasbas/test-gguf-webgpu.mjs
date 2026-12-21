// Exercise the same worker functions with byte-addressable fake GPU buffers.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createGPUCommands } from './gguf-webgpu.mjs';

const usage = { MAP_READ: 1, COPY_SRC: 4, COPY_DST: 8, UNIFORM: 64 };
const size = 64 * 1024;

function harness() {
  const gpu = vm.runInNewContext(`(${createGPUCommands})()`, { GPUBufferUsage: usage, GPUMapMode: { READ: 1 } });
  const writes = [], reads = [], copies = [];
  let refuseRead = false;
  const device = {
    createBuffer(desc) {
      return {
        ...desc, bytes: new Uint8Array(desc.size),
        async mapAsync() {
          reads.push(this);
          if (refuseRead) {
            refuseRead = false;
            throw new Error('readback unavailable');
          }
          this.mapped = true;
        },
        unmap() { this.mapped = false; },
        destroy() { this.destroyed = true; },
      };
    },
    createCommandEncoder() {
      const tasks = [];
      return {
        copyBufferToBuffer(a, i, b, j, length) {
          tasks.push(() => {
            assert.ok(!a.destroyed && !b.destroyed && !b.mapped);
            copies.push([a, b]);
            b.bytes.set(a.bytes.subarray(i, i + length), j);
          });
        },
        beginComputePass() {},
        finish() { return () => tasks.forEach(task => task()); },
      };
    },
    createBindGroup(desc) { return { desc }; },
    queue: {
      writeBuffer(buffer, offset, data, start, length) {
        writes.push([offset, length]);
        buffer.bytes.set(data.subarray(start, start + length), offset);
      },
      submit(commands) { commands.forEach(command => command()); },
      async onSubmittedWorkDone() {},
    },
  };
  const { queue } = device;
  const src = gpu.buffer(device, { usage: 140, size: size + 8 });
  const dst = gpu.buffer(device, { usage: 9, size: size * 2 });
  function copy(a = src, b = dst, offset = 0, length = size, extra = false) {
    const encoder = gpu.encoder(device);
    if (extra) gpu.begin(encoder);
    gpu.copy(encoder, a, offset, b, 0, length);
    gpu.submit(queue, [gpu.finish(encoder)]);
  }
  async function read(length = size) {
    await gpu.map(dst, 1, 0, length);
    const mapped = gpu.mapped(dst);
    assert.ok(mapped.mapped);
    assert.equal(mapped.bytes[0], dst.bytes[0]);
    assert.ok(mapped.bytes.subarray(0, length).every((byte, i) => byte === dst.bytes[i]));
    gpu.unmap(dst);
    assert.ok(!mapped.mapped);
    return mapped;
  }
  return { gpu, device, queue, src, dst, copy, read, writes, reads, copies,
    refuseNextRead() { refuseRead = true; } };
}

export function registerGPUChecks(check) {
  check('GGUF WebGPU reuses matching bind groups and rejects a changed resource, range, layout or binding', async () => {
    const { gpu, device, src, dst, copy, read } = harness();
    const pipeline = { getBindGroupLayout: () => ({}) };
    const layout = gpu.layout(pipeline, 0);
    assert.equal(gpu.layout(pipeline, 0), layout);
    assert.notEqual(gpu.layout(pipeline, 1), layout);
    async function bind(buffer, offset = 0, size = 256, binding = 0, shape = layout) {
      const group = gpu.bind(device, { layout: shape, entries: [{ binding, resource: { buffer, offset, size } }] });
      copy();
      await read();
      return group;
    }
    const a = await bind(src);
    assert.equal(await bind(src), a);
    const variants = [[dst], [dst, 4], [dst, 4, 512], [dst, 4, 512, 1], [dst, 4, 512, 1, {}]];
    let last = a;
    for (const args of variants) {
      const next = await bind(...args);
      assert.notEqual(next, last);
      last = next;
    }
  });

  check('GGUF WebGPU merges uniform writes and preserves gaps, overlaps, source lifetimes and GPU copies', async () => {
    const { gpu, device, queue, src, copy, writes } = harness();
    const uniform = gpu.buffer(device, { usage: 72, size: 32 });
    const data = new Uint8Array(16).fill(1);
    gpu.write(queue, uniform, 0, data, 16);
    data.fill(2);
    gpu.write(queue, uniform, 8, data, 16);
    gpu.submit(queue, []);
    assert.deepEqual(writes, [[0, 24]]);
    assert.deepEqual([...uniform.bytes], [...Array(8).fill(1), ...Array(16).fill(2), ...Array(8).fill(0)]);
    const update = () => {
      for (const i of [24, 0]) gpu.write(queue, uniform, i, data.subarray(0, 4), 4);
      gpu.submit(queue, []);
    };
    update();
    assert.equal(uniform.bytes[12], 2);
    src.bytes.fill(7);
    copy(src, uniform, 0, 32);
    update();
    assert.equal(uniform.bytes[12], 7);
    assert.equal(writes.length, 4);
    gpu.write(queue, uniform, 0, data, 16);
    assert.equal(writes.length, 5);
  });

  check('GGUF WebGPU overlaps a repeated read with the fence and still executes the real copy', async () => {
    const { gpu, src, dst, queue, copy, read, copies, reads } = harness();
    copy();
    assert.ok(await read() === dst);
    src.bytes.fill(13);
    await gpu.wait(queue);
    assert.equal(reads.length, 2);
    copy();
    assert.ok(await read() !== dst);
    assert.equal(copies.length, 3);
    assert.equal(reads.length, 2);
    gpu.destroy(src);
    await gpu.wait(queue);
    assert.equal(copies.length, 3);
    assert.ok(reads[1].destroyed);
  });

  check('GGUF WebGPU falls back on a different copy, extra commands, intervening writes or failed maps', async () => {
    for (const change of ['offset', 'size', 'compute', 'write', 'multiple', 'reject']) {
      const { gpu, src, dst, queue, copy, read, refuseNextRead } = harness();
      copy();
      await read();
      src.bytes.fill(3);
      if (change === 'reject') refuseNextRead();
      await gpu.wait(queue);
      const n = change === 'size' ? size / 2 : size;
      if (change === 'write') gpu.write(queue, src, 0, new Uint8Array(4).fill(42), 4);
      if (change === 'multiple') copy();
      copy(src, dst, change === 'offset' ? 8 : 0, n, change === 'compute');
      assert.ok(await read(n) === dst, change);
    }
  });
}
