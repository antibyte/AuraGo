(()=>{var wt=Object.defineProperty,vt=Object.defineProperties,kt=Object.getOwnPropertyDescriptors,oe=Object.getOwnPropertySymbols,Ke=Object.prototype.hasOwnProperty,Qe=Object.prototype.propertyIsEnumerable,ke=(t,e)=>(e=Symbol[t])?e:Symbol.for("Symbol."+t),At=Math.pow,Ae=(t,e,r)=>e in t?wt(t,e,{enumerable:!0,configurable:!0,writable:!0,value:r}):t[e]=r,k=(t,e)=>{for(var r in e||(e={}))Ke.call(e,r)&&Ae(t,r,e[r]);if(oe)for(var r of oe(e))Qe.call(e,r)&&Ae(t,r,e[r]);return t},q=(t,e)=>vt(t,kt(e)),Pe=(t,e)=>{var r={};for(var n in t)Ke.call(t,n)&&e.indexOf(n)<0&&(r[n]=t[n]);if(t!=null&&oe)for(var n of oe(t))e.indexOf(n)<0&&Qe.call(t,n)&&(r[n]=t[n]);return r},h=(t,e,r)=>Ae(t,typeof e!="symbol"?e+"":e,r),c=(t,e,r)=>new Promise((n,s)=>{var a=i=>{try{o(r.next(i))}catch(u){s(u)}},l=i=>{try{o(r.throw(i))}catch(u){s(u)}},o=i=>i.done?n(i.value):Promise.resolve(i.value).then(a,l);o((r=r.apply(t,e)).next())}),Y=function(t,e){this[0]=t,this[1]=e},Se=(t,e,r)=>{var n=(l,o,i,u)=>{try{var f=r[l](o),_=(o=f.value)instanceof Y,y=f.done;Promise.resolve(_?o[0]:o).then(p=>_?n(l==="return"?l:"next",o[1]?{done:p.done,value:p.value}:p,i,u):i({value:p,done:y})).catch(p=>n("throw",p,i,u))}catch(p){u(p)}},s=l=>a[l]=o=>new Promise((i,u)=>n(l,o,i,u)),a={};return r=r.apply(t,e),a[ke("asyncIterator")]=()=>a,s("next"),s("throw"),s("return"),a},Xe=(t,e,r)=>(e=t[ke("asyncIterator")])?e.call(t):(t=t[ke("iterator")](),e={},r=(n,s)=>(s=t[n])&&(e[n]=a=>new Promise((l,o,i)=>(a=s.call(t,a),i=a.done,Promise.resolve(a.value).then(u=>l({value:u,done:i}),o)))),r("next"),r("return"),e),Ze={maxFileSize:4*1024*1024*1024-1,shardSize:2*1024*1024*1024},et=1179993927,tt="general.alignment",Nt="split.no",nt="split.count",Mt="split.tensors.count",Et={0:1,1:1,2:2,3:2,4:4,5:4,6:4,7:1,10:8,11:8,12:8},rt=class extends Error{},St=class{constructor(t){this.bytes=t,h(this,"pos",0),h(this,"view"),this.view=new DataView(t.buffer,t.byteOffset,t.byteLength)}need(t){if(this.pos+t>this.bytes.byteLength)throw new rt}u32(){this.need(4);let t=this.view.getUint32(this.pos,!0);return this.pos+=4,t}u16(){this.need(2);let t=this.view.getUint16(this.pos,!0);return this.pos+=2,t}u64(){this.need(8);let t=Number(this.view.getBigUint64(this.pos,!0));return this.pos+=8,t}skip(t){this.need(t),this.pos+=t}str(){let t=this.u64();this.need(t);let e=new TextDecoder().decode(this.bytes.subarray(this.pos,this.pos+t));return this.pos+=t,e}skipValue(t){if(t===8)this.skip(this.u64());else if(t===9){let e=this.u32(),r=this.u64();if(e===8||e===9)for(let n=0;n<r;n++)this.skipValue(e);else this.skip(r*this.typeSize(e))}else this.skip(this.typeSize(t))}slice(t){return this.bytes.slice(t,this.pos)}typeSize(t){let e=Et[t];if(e===void 0)throw new Error(`Unknown GGUF type ${t}`);return e}},Rt=t=>{let e=new St(t);if(e.u32()!==et)throw new Error("Not a GGUF file");let r=e.u32();if(r<2)throw new Error(`Unsupported GGUF version ${r}`);let n=e.u64(),s=e.u64(),a=[],l=32,o=0,i="",u="";for(let y=0;y<s;y++){let p=e.pos,d=e.str(),m=e.u32();d===tt&&m===4?l=e.u32():d===nt&&m===2?o=e.u16():d==="general.architecture"&&m===8?i=e.str():d==="general.type"&&m===8?u=e.str():e.skipValue(m),a.push({key:d,raw:e.slice(p)})}let f=[];for(let y=0;y<n;y++){let p=e.pos,d=e.str(),m=e.u32();e.skip(m*8+4);let A=e.slice(p);f.push({name:d,raw:A,offset:e.u64()})}let _=Math.ceil(e.pos/l)*l;return{version:r,splitCount:o,arch:i,type:u,kvs:a,tensors:f,alignment:l,dataStart:_}},st=t=>c(void 0,null,function*(){let e=8388608;for(;;){e=Math.min(e,t.size);let r=new Uint8Array(yield t.slice(0,e).arrayBuffer());try{return Rt(r)}catch(n){if(!(n instanceof rt)||e===t.size)throw n;e*=4}}}),xt=t=>c(void 0,null,function*(){let e=yield st(t);return{arch:e.arch,type:e.type,splitCount:e.splitCount,tensorNames:e.tensors.map(r=>r.name)}}),Ct=class{constructor(){h(this,"parts",[]),h(this,"length",0)}bytes(t){this.parts.push(t),this.length+=t.byteLength}num(t,e,r){let n=new Uint8Array(e);r(new DataView(n.buffer)),this.bytes(n)}u16(t){this.num(t,2,e=>e.setUint16(0,t,!0))}u32(t){this.num(t,4,e=>e.setUint32(0,t,!0))}i32(t){this.num(t,4,e=>e.setInt32(0,t,!0))}u64(t){this.num(t,8,e=>e.setBigUint64(0,BigInt(t),!0))}str(t){let e=new TextEncoder().encode(t);this.u64(e.byteLength),this.bytes(e)}finish(t){let e=Math.ceil(this.length/t)*t,r=new Uint8Array(e),n=0;for(let s of this.parts)r.set(s,n),n+=s.byteLength;return r}},Pt=t=>c(void 0,null,function*(){let{maxFileSize:e,shardSize:r}=Ze;if(t.size<e)return[t];let n=yield st(t);if(n.splitCount>1)throw new Error("A shard of a split GGUF is bigger than 4GB, please split the model into smaller shards");let{tensors:s,alignment:a,dataStart:l}=n,o=t.size-l,i=[],u=0;s.forEach((p,d)=>{let m=d+1<s.length?s[d+1].offset:o;if(m<p.offset||d===0&&p.offset!==0)throw new Error("GGUF tensors are not stored in order");(i.length===0||m-u>r)&&(i.push([]),u=p.offset),i[i.length-1].push(p)});let f=n.kvs.find(p=>p.key===tt),_=(t.name||"model").replace(/\.gguf$/i,""),y=p=>String(p).padStart(5,"0");return i.map((p,d)=>{let m=p[0].offset,A=d+1<i.length?i[d+1][0].offset:o,g=d===0?n.kvs.filter(F=>!F.key.startsWith("split.")):f?[f]:[],M=new Ct;M.u32(et),M.u32(n.version),M.u64(p.length),M.u64(g.length+3);for(let F of g)M.bytes(F.raw);M.str(Nt),M.u32(2),M.u16(d),M.str(nt),M.u32(2),M.u16(i.length),M.str(Mt),M.u32(5),M.i32(s.length);for(let F of p)M.bytes(F.raw),M.u64(F.offset-m);let I=M.finish(a),L=t.slice(l+m,l+A);return new File([I,L],`${_}-${y(d+1)}-of-${y(i.length)}.gguf`)})}),at=1,lt={erro_evt:{name:"erro_evt",structName:"glue_msg_error",className:"GlueMsgError",fields:[{type:"str",name:"message",isNullable:!1}]},load_req:{name:"load_req",structName:"glue_msg_load_req",className:"GlueMsgLoadReq",fields:[{type:"arr_str",name:"model_paths",isNullable:!1},{type:"str",name:"mmproj_path",isNullable:!0},{type:"bool",name:"n_ctx_auto",isNullable:!1},{type:"bool",name:"use_mmap",isNullable:!1},{type:"bool",name:"use_mlock",isNullable:!1},{type:"int",name:"n_gpu_layers",isNullable:!1},{type:"bool",name:"token_embd_on_gpu",isNullable:!0},{type:"bool",name:"moe_cpu",isNullable:!0},{type:"bool",name:"moe_disk",isNullable:!0},{type:"int",name:"moe_cache_mib",isNullable:!0},{type:"int",name:"rpc_mem_max",isNullable:!0},{type:"int",name:"n_ctx",isNullable:!1},{type:"int",name:"n_threads",isNullable:!1},{type:"str",name:"model_alias",isNullable:!0},{type:"int",name:"log_level",isNullable:!0},{type:"bool",name:"embeddings",isNullable:!0},{type:"bool",name:"offload_kqv",isNullable:!0},{type:"int",name:"n_batch",isNullable:!0},{type:"int",name:"n_ubatch",isNullable:!0},{type:"int",name:"n_parallel",isNullable:!0},{type:"str",name:"pooling_type",isNullable:!0},{type:"str",name:"rope_scaling_type",isNullable:!0},{type:"float",name:"rope_freq_base",isNullable:!0},{type:"float",name:"rope_freq_scale",isNullable:!0},{type:"float",name:"yarn_ext_factor",isNullable:!0},{type:"float",name:"yarn_attn_factor",isNullable:!0},{type:"float",name:"yarn_beta_fast",isNullable:!0},{type:"float",name:"yarn_beta_slow",isNullable:!0},{type:"int",name:"yarn_orig_ctx",isNullable:!0},{type:"str",name:"cache_type_k",isNullable:!0},{type:"str",name:"cache_type_v",isNullable:!0},{type:"bool",name:"kv_unified",isNullable:!0},{type:"bool",name:"flash_attn",isNullable:!0},{type:"bool",name:"swa_full",isNullable:!0},{type:"int",name:"n_ctx_checkpoints",isNullable:!0},{type:"int",name:"checkpoint_min_step",isNullable:!0},{type:"str",name:"chat_template",isNullable:!0},{type:"bool",name:"jinja",isNullable:!0},{type:"arr_str",name:"default_template_kwargs_keys",isNullable:!0},{type:"arr_str",name:"default_template_kwargs_vals",isNullable:!0},{type:"bool",name:"reasoning",isNullable:!0},{type:"int",name:"image_min_tokens",isNullable:!0},{type:"int",name:"image_max_tokens",isNullable:!0},{type:"bool",name:"warmup",isNullable:!0},{type:"bool",name:"no_kv_offload",isNullable:!0},{type:"bool",name:"mmproj_offload",isNullable:!0},{type:"bool",name:"cont_batching",isNullable:!0},{type:"int",name:"n_keep",isNullable:!0},{type:"bool",name:"ctx_shift",isNullable:!0},{type:"bool",name:"cache_idle_slots",isNullable:!0},{type:"int",name:"n_cache_reuse",isNullable:!0},{type:"arr_str",name:"lora_paths",isNullable:!0},{type:"arr_float",name:"lora_scales",isNullable:!0},{type:"bool",name:"lora_init_without_apply",isNullable:!0},{type:"str",name:"spec_draft_model",isNullable:!0},{type:"int",name:"spec_draft_ngl",isNullable:!0},{type:"int",name:"spec_draft_n_max",isNullable:!0},{type:"int",name:"spec_draft_n_min",isNullable:!0},{type:"float",name:"spec_draft_p_min",isNullable:!0},{type:"int",name:"spec_draft_threads",isNullable:!0},{type:"int",name:"spec_draft_threads_batch",isNullable:!0},{type:"str",name:"spec_type",isNullable:!0},{type:"int",name:"spec_ngram_simple_size_n",isNullable:!0},{type:"int",name:"spec_ngram_simple_size_m",isNullable:!0},{type:"int",name:"spec_ngram_simple_min_hits",isNullable:!0},{type:"int",name:"spec_ngram_mod_n_min",isNullable:!0},{type:"int",name:"spec_ngram_mod_n_max",isNullable:!0},{type:"int",name:"spec_ngram_mod_n_match",isNullable:!0},{type:"arr_str",name:"kv_overrides_keys",isNullable:!0},{type:"arr_str",name:"kv_overrides_vals",isNullable:!0},{type:"int",name:"reasoning_budget_tokens",isNullable:!0},{type:"str",name:"reasoning_budget_message",isNullable:!0},{type:"str",name:"reasoning_format",isNullable:!0},{type:"bool",name:"skip_chat_parsing",isNullable:!0},{type:"bool",name:"prefill_assistant",isNullable:!0}]},load_res:{name:"load_res",structName:"glue_msg_load_res",className:"GlueMsgLoadRes",fields:[{type:"bool",name:"success",isNullable:!1},{type:"int",name:"n_rpc_workers",isNullable:!1},{type:"int",name:"n_ctx",isNullable:!1},{type:"int",name:"n_batch",isNullable:!1},{type:"int",name:"n_ubatch",isNullable:!1},{type:"int",name:"n_vocab",isNullable:!1},{type:"int",name:"n_ctx_train",isNullable:!1},{type:"int",name:"n_embd",isNullable:!1},{type:"int",name:"n_layer",isNullable:!1},{type:"arr_str",name:"metadata_key",isNullable:!1},{type:"arr_str",name:"metadata_val",isNullable:!1},{type:"int",name:"token_bos",isNullable:!1},{type:"int",name:"token_eos",isNullable:!1},{type:"int",name:"token_eot",isNullable:!1},{type:"arr_int",name:"list_tokens_eog",isNullable:!1},{type:"bool",name:"add_bos_token",isNullable:!1},{type:"bool",name:"add_eos_token",isNullable:!1},{type:"bool",name:"has_encoder",isNullable:!1},{type:"int",name:"token_decoder_start",isNullable:!1},{type:"str",name:"media_marker",isNullable:!1},{type:"bool",name:"has_image_input",isNullable:!1},{type:"bool",name:"has_audio_input",isNullable:!1},{type:"bool",name:"has_video_input",isNullable:!1},{type:"bool",name:"has_audio_output",isNullable:!1},{type:"bool",name:"has_chat",isNullable:!1},{type:"bool",name:"has_audio_stream",isNullable:!1},{type:"bool",name:"has_live_asr",isNullable:!1},{type:"bool",name:"has_audio_duplex",isNullable:!1},{type:"int",name:"audio_input_rate",isNullable:!1},{type:"int",name:"audio_output_rate",isNullable:!1},{type:"int",name:"audio_output_channels",isNullable:!1},{type:"arr_str",name:"audio_voices",isNullable:!1}]},cmpl_req:{name:"cmpl_req",structName:"glue_msg_completion_req",className:"GlueMsgCompletionReq",fields:[{type:"bool",name:"is_chat",isNullable:!1},{type:"bool",name:"is_asr",isNullable:!1},{type:"str",name:"data_json",isNullable:!1},{type:"arr_raw",name:"files",isNullable:!1}]},cmpl_res:{name:"cmpl_res",structName:"glue_msg_completion_res",className:"GlueMsgCompletionRes",fields:[{type:"bool",name:"success",isNullable:!1},{type:"int",name:"req_id",isNullable:!1}]},embd_req:{name:"embd_req",structName:"glue_msg_embedding_req",className:"GlueMsgEmbeddingReq",fields:[{type:"str",name:"data_json",isNullable:!1},{type:"arr_raw",name:"files",isNullable:!1}]},embd_res:{name:"embd_res",structName:"glue_msg_embedding_res",className:"GlueMsgEmbeddingRes",fields:[{type:"bool",name:"success",isNullable:!1},{type:"str",name:"message",isNullable:!1},{type:"int",name:"req_id",isNullable:!1}]},rrnk_req:{name:"rrnk_req",structName:"glue_msg_rerank_req",className:"GlueMsgRerankReq",fields:[{type:"str",name:"data_json",isNullable:!1}]},rrnk_res:{name:"rrnk_res",structName:"glue_msg_rerank_res",className:"GlueMsgRerankRes",fields:[{type:"bool",name:"success",isNullable:!1},{type:"int",name:"req_id",isNullable:!1}]},sys1_req:{name:"sys1_req",structName:"glue_msg_systemone_req",className:"GlueMsgSystemoneReq",fields:[{type:"str",name:"data_json",isNullable:!1}]},sys1_res:{name:"sys1_res",structName:"glue_msg_systemone_res",className:"GlueMsgSystemoneRes",fields:[{type:"bool",name:"success",isNullable:!1},{type:"int",name:"req_id",isNullable:!1}]},tts__req:{name:"tts__req",structName:"glue_msg_tts_req",className:"GlueMsgTtsReq",fields:[{type:"str",name:"data_json",isNullable:!1},{type:"arr_raw",name:"files",isNullable:!1}]},tts__res:{name:"tts__res",structName:"glue_msg_tts_res",className:"GlueMsgTtsRes",fields:[{type:"bool",name:"success",isNullable:!1},{type:"str",name:"message",isNullable:!1},{type:"int",name:"req_id",isNullable:!1}]},rtst_req:{name:"rtst_req",structName:"glue_msg_realtime_start_req",className:"GlueMsgRealtimeStartReq",fields:[{type:"str",name:"data_json",isNullable:!1}]},rtst_res:{name:"rtst_res",structName:"glue_msg_realtime_start_res",className:"GlueMsgRealtimeStartRes",fields:[{type:"bool",name:"success",isNullable:!1},{type:"str",name:"message",isNullable:!1},{type:"int",name:"req_id",isNullable:!1}]},rtsd_req:{name:"rtsd_req",structName:"glue_msg_realtime_send_req",className:"GlueMsgRealtimeSendReq",fields:[{type:"int",name:"req_id",isNullable:!1},{type:"str",name:"data_json",isNullable:!1}]},rtsd_res:{name:"rtsd_res",structName:"glue_msg_realtime_send_res",className:"GlueMsgRealtimeSendRes",fields:[{type:"bool",name:"success",isNullable:!1}]},gres_req:{name:"gres_req",structName:"glue_msg_get_result_req",className:"GlueMsgGetResultReq",fields:[{type:"int",name:"req_id",isNullable:!1}]},gres_res:{name:"gres_res",structName:"glue_msg_get_result_res",className:"GlueMsgGetResultRes",fields:[{type:"bool",name:"success",isNullable:!1},{type:"bool",name:"has_more",isNullable:!1},{type:"bool",name:"is_error",isNullable:!1},{type:"str",name:"data_json",isNullable:!1},{type:"raw",name:"data_raw",isNullable:!1}]},cncl_req:{name:"cncl_req",structName:"glue_msg_cancel_req",className:"GlueMsgCancelReq",fields:[{type:"int",name:"req_id",isNullable:!1}]},cncl_res:{name:"cncl_res",structName:"glue_msg_cancel_res",className:"GlueMsgCancelRes",fields:[{type:"bool",name:"success",isNullable:!1}]},slsv_req:{name:"slsv_req",structName:"glue_msg_slot_save_req",className:"GlueMsgSlotSaveReq",fields:[{type:"int",name:"id_slot",isNullable:!1}]},slsv_res:{name:"slsv_res",structName:"glue_msg_slot_save_res",className:"GlueMsgSlotSaveRes",fields:[{type:"bool",name:"success",isNullable:!1},{type:"str",name:"message",isNullable:!1},{type:"int",name:"n_tokens",isNullable:!1},{type:"raw",name:"data",isNullable:!1}]},slrs_req:{name:"slrs_req",structName:"glue_msg_slot_restore_req",className:"GlueMsgSlotRestoreReq",fields:[{type:"int",name:"id_slot",isNullable:!1},{type:"raw",name:"data",isNullable:!1}]},slrs_res:{name:"slrs_res",structName:"glue_msg_slot_restore_res",className:"GlueMsgSlotRestoreRes",fields:[{type:"bool",name:"success",isNullable:!1},{type:"str",name:"message",isNullable:!1},{type:"int",name:"n_tokens",isNullable:!1}]},tokn_req:{name:"tokn_req",structName:"glue_msg_tokenize_req",className:"GlueMsgTokenizeReq",fields:[{type:"str",name:"data_json",isNullable:!1}]},tokn_res:{name:"tokn_res",structName:"glue_msg_tokenize_res",className:"GlueMsgTokenizeRes",fields:[{type:"str",name:"data_json",isNullable:!1}]},dtkn_req:{name:"dtkn_req",structName:"glue_msg_detokenize_req",className:"GlueMsgDetokenizeReq",fields:[{type:"str",name:"data_json",isNullable:!1}]},dtkn_res:{name:"dtkn_res",structName:"glue_msg_detokenize_res",className:"GlueMsgDetokenizeRes",fields:[{type:"str",name:"data_json",isNullable:!1}]},tbop_req:{name:"tbop_req",structName:"glue_msg_test_backend_ops_req",className:"GlueMsgTestBackendOpsReq",fields:[{type:"arr_str",name:"args",isNullable:!1}]},tbop_res:{name:"tbop_res",structName:"glue_msg_test_backend_ops_res",className:"GlueMsgTestBackendOpsRes",fields:[{type:"int",name:"retcode",isNullable:!1},{type:"bool",name:"success",isNullable:!1}]}},te=new Uint8Array([71,76,85,69]),Re=0,Ut=1,Tt=2,It=3,Lt=4,Ft=5,Dt=6,Ot=7,qt=8,zt=9,Wt=10,ot={str:Lt,int:Tt,float:It,bool:Ut,raw:Ft,arr_str:zt,arr_int:Ot,arr_float:qt,arr_bool:Dt,arr_raw:Wt,null:Re};function Gt(t){let e=0,r=new DataView(t.buffer),n=()=>{let g=r.getUint32(e,!0);return e+=4,g},s=()=>{let g=r.getInt32(e,!0);return e+=4,g},a=()=>{let g=r.getFloat32(e,!0);return e+=4,g},l=()=>n()!==0,o=g=>{let M=g??n(),I=new TextDecoder().decode(t.slice(e,e+M));return e+=M,I},i=()=>{let g=n(),M=t.slice(e,e+g);return e+=g,M},u=g=>{let M=n(),I=new Array(M);for(let L=0;L<M;L++)I[L]=g();return I},f=()=>null,_=g=>{switch(g.type){case"str":return o();case"int":return s();case"float":return a();case"bool":return l();case"raw":return i();case"arr_str":return u(o);case"arr_int":return u(s);case"arr_float":return u(a);case"arr_bool":return u(l);case"arr_raw":return u(i);case"null":return f()}},y=t[0]===te[0]&&t[1]===te[1]&&t[2]===te[2]&&t[3]===te[3];if(e+=4,!y)throw new Error("Invalid magic number");if(n()!==at)throw new Error("Invalid version number");let d=o(8),m=lt[d];if(!m)throw new Error(`Unknown message name: ${d}`);let A={_name:d};for(let g of m.fields){let M=n();if(M===Re){if(!g.isNullable)throw new Error(`${d}: Expect field ${g.name} to be non-nullable`);A[g.name]=null;continue}if(M!==ot[g.type])throw new Error(`${d}: Expect field ${g.name} to have type ${g.type}`);A[g.name]=_(g)}return A}function Bt(t){let e=lt[t._name];if(!e)throw new Error(`Unknown message name: ${t._name}`);let r=[],n=d=>{let m=new ArrayBuffer(4);new DataView(m).setUint32(0,d,!0),r.push(new Uint8Array(m))},s=d=>{let m=new ArrayBuffer(4);new DataView(m).setInt32(0,d,!0),r.push(new Uint8Array(m))},a=d=>{let m=new ArrayBuffer(4);new DataView(m).setFloat32(0,d,!0),r.push(new Uint8Array(m))},l=d=>{n(d?1:0)},o=d=>{let m=new TextEncoder().encode(d);n(m.byteLength),r.push(m)},i=d=>{n(d.byteLength),r.push(d)},u=(d,m)=>{n(d.length);for(let A of d)m(A)},f=()=>{};r.push(te),n(at);{let d=new TextEncoder().encode(t._name);r.push(d)}for(let d of e.fields){let m=t[d.name];if(!d.isNullable&&m==null)throw new Error(`${t._name}: Expect field ${d.name} to be non-nullable`);if(m==null){n(Re);continue}switch(n(ot[d.type]),d.type){case"str":o(m);break;case"int":s(m);break;case"float":a(m);break;case"bool":l(m);break;case"raw":i(m);break;case"arr_str":u(m,o);break;case"arr_int":u(m,s);break;case"arr_float":u(m,a);break;case"arr_bool":u(m,l);break;case"arr_raw":u(m,i);break;case"null":f();break}}let _=r.reduce((d,m)=>d+m.byteLength,0),y=new Uint8Array(_),p=0;for(let d of r)y.set(d,p),p+=d.byteLength;return y}var An=new TextDecoder,Ue=/-(\d{5})-of-(\d{5})\.gguf(?:\?.*)?$/,Te=t=>{let e=t.match(Ue);return e?{baseURL:t.replace(Ue,""),current:parseInt(e[1]),total:parseInt(e[2])}:{baseURL:t,current:1,total:1}},jt=t=>{t.every(r=>!!r.name)&&t.length>1&&t.sort((n,s)=>{let a=Te(n.name),l=Te(s.name);return a.current-l.current})},$t=t=>new Promise(e=>setTimeout(e,t)),Ie=t=>typeof document>"u"?new URL(t,self.location.href).href:new URL(t,document.baseURI).href,Le=(t,e)=>Array(Math.max(e-String(t).length+1,0)).join("0")+t,he=t=>t.reduce((e,r)=>e+r,0),ce=t=>!!t?.startsWith,it="mmproj.gguf",ct="draft.gguf",Fe=t=>c(void 0,null,function*(){let e;try{e=yield xt(t)}catch{return{role:"model"}}if(e.arch==="clip")return{role:"mmproj"};if(e.type==="adapter")return{role:"lora"};if(e.arch==="dflash")return{role:"draft",spec_type:"draft-dflash"};if(e.arch==="eagle3")return{role:"draft",spec_type:"draft-eagle3"};if(e.splitCount<=1){let r=new Set,n=new Set;for(let s of e.tensorNames){let a=s.match(/^blk\.(\d+)\.(nextn\.)?/);a&&(r.add(a[1]),a[2]&&n.add(a[1]))}if(n.size>0&&[...r].every(s=>n.has(s)))return{role:"draft",spec_type:"draft-mtp"}}return{role:"model"}}),Ht=(t,e,...r)=>c(void 0,[t,e,...r],function*(n,s,a=[]){let l=[],o=null,i=null,u=[...a],f=(A,g)=>{if(i)throw new Error("More than one speculative draft model is given");i={blob:A,spec_type:g}};if(s){let A=yield Fe(s);f(s,A.role==="draft"?A.spec_type:"draft-simple")}for(let A of n){let g=yield Fe(A);if(g.role==="mmproj"){if(o)throw new Error("More than one mmproj file is given");o=A}else g.role==="lora"?u.push(A):g.role==="draft"?f(A,g.spec_type):l.push(A)}if(l.length===0)throw new Error("No model file is given");l.length===1&&l.splice(0,1,...yield Pt(l[0])),jt(l);let _=l.map((A,g)=>({blob:A,name:`model-${Le(g+1,5)}-of-${Le(l.length,5)}.gguf`})),y=o?{blob:o,name:it}:null,p=i,d=p?{blob:p.blob,name:ct,spec_type:p.spec_type}:null,m=u.map((A,g)=>({blob:A,name:`lora-${g+1}.gguf`}));return{llm:_,mmproj:y,draft:d,loras:m,all:[..._,...y?[y]:[],...d?[{blob:d.blob,name:d.name}]:[],...m]}}),De=()=>(t=>c(void 0,null,function*(){try{return typeof MessageChannel<"u"&&new MessageChannel().port1.postMessage(new SharedArrayBuffer(1)),WebAssembly.validate(t)}catch{return!1}}))(new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,3,2,1,0,5,4,1,3,1,1,10,11,1,9,0,65,0,254,16,2,0,26,11])),Jt=()=>c(void 0,null,function*(){return WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,3,2,1,0,10,8,1,6,0,6,64,25,11,11]))}),Yt=()=>c(void 0,null,function*(){return WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11]))}),ie=()=>!!WebAssembly.Suspending,Oe=()=>!!navigator.gpu,ut=()=>WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,15,1,13,0,65,0,253,15,65,0,253,15,253,128,2,11])),Vt=()=>c(void 0,null,function*(){if(!(yield Jt()))throw new Error("WebAssembly runtime does not support exception handling");if(!(yield Yt()))throw new Error("WebAssembly runtime does not support SIMD")}),fe=()=>!!navigator.userAgent.match(/Firefox\/([0-9\.]+)(?:\s|$)/),Kt=/^.*\.gguf(?:\?.*)?$/,Qt=t=>Kt.test(t),dt=()=>!!navigator.userAgent.match(/Version\/([0-9\._]+).*Mobile.*Safari.*/),ht=t=>{let e=URL.createObjectURL(ce(t)?new Blob([t],{type:"text/javascript"}):t);try{return new Worker(e,{type:location.protocol==="file:"?"classic":"module"})}finally{URL.revokeObjectURL(e)}},Xt=t=>(...e)=>{let r=[],n,s;return r.push(new Promise((a,l)=>{n=a,s=l})),t(...e,(a,l,o)=>{if(o){s(o);return}n([a,l]),r.push(new Promise((i,u)=>{n=i,s=u}))}),(function(){return Se(this,null,function*(){let a;for(let l=0,o=!1;!o;l++)[a,o]=yield new Y(r[l]),delete r[l],a!==void 0&&(yield a)})})()},Ne=t=>ie()||t,Zt=()=>!ie()||!ut(),qe=16,me={autoMinSize:2.5*1024*1024*1024,mainMemMax:3584,singleThreadMemMax:4096},pe="b13358-08c00f2",en=`// Start the main llama.cpp
let wllamaMalloc;
let wllamaStart;
let wllamaAction;
let wllamaExit;
let wllamaDebug;
let wllamaRpcServe;

let Module = null;
let lastStack = '';
let isAborted = false;
let hasMultithread = false;

//////////////////////////////////////////////////////////////
// UTILS
//////////////////////////////////////////////////////////////

// send message back to main thread
const msg = (data, transfer) => postMessage(data, transfer);

// Convert CPP log into JS log
const cppLogToJSLog = (line) => {
  const matched = line.match(/@@(DEBUG|INFO|WARN|ERROR)@@(.*)/);
  return !!matched
    ? {
        level: (matched[1] === 'INFO' ? 'debug' : matched[1]).toLowerCase(),
        text: matched[2],
      }
    : { level: 'log', text: line };
};

const getHeapU8 = () => {
  const buffer = Module.wasmMemory.buffer;
  return new Uint8Array(buffer);
};

// Get module config that forwards stdout/err to main thread
const getWModuleConfig = (_argMainScriptBlob, wasmModule) => {
  var pathConfig = RUN_OPTIONS.pathConfig;
  var pthreadPoolSize = RUN_OPTIONS.nbThread;
  var argMainScriptBlob = _argMainScriptBlob;

  hasMultithread = pthreadPoolSize > 1;

  msg({
    verb: 'console.debug',
    args: [
      \`Multithread enabled: \${hasMultithread}, pthreadPoolSize: \${pthreadPoolSize}\`,
    ],
  });

  if (!pathConfig['wllama.wasm']) {
    throw new Error('"wllama.wasm" is missing in pathConfig');
  }
  return {
    noInitialRun: true,
    // wasm is compiled by main thread; onSuccess needs the module to share it with pthreads
    instantiateWasm: function (imports, onSuccess) {
      WebAssembly.instantiate(wasmModule, imports)
        .then((instance) => onSuccess(instance, wasmModule))
        .catch(handleError);
      return {};
    },
    print: function (text) {
      if (arguments.length > 1)
        text = Array.prototype.slice.call(arguments).join(' ');
      msg({ verb: 'console.log', args: [text] });
    },
    printErr: function (text) {
      if (arguments.length > 1)
        text = Array.prototype.slice.call(arguments).join(' ');
      if (text.startsWith('@@STACK@@')) {
        lastStack = text.slice('@@STACK@@'.length);
        return;
      }
      const logLine = cppLogToJSLog(text);
      msg({ verb: 'console.' + logLine.level, args: [logLine.text] });
    },
    locateFile: function (filename, basePath) {
      const p = pathConfig[filename];
      const truncate = (str) =>
        str.length > 128 ? \`\${str.substr(0, 128)}...\` : str;
      if (filename.match(/wllama\\.worker\\.js/)) {
        msg({
          verb: 'console.error',
          args: [
            '"wllama.worker.js" is removed from v2.2.1. Hint: make sure to clear browser\\'s cache.',
          ],
        });
      } else {
        msg({
          verb: 'console.debug',
          args: [\`Loading "\${filename}" from "\${truncate(p)}"\`],
        });
        return p;
      }
    },
    mainScriptUrlOrBlob: hasMultithread
      ? argMainScriptBlob
      : 'throw new Error("Multithreading is not enabled")',
    pthreadPoolSize: hasMultithread ? pthreadPoolSize : 0,
    wasmMemory: hasMultithread ? getWasmMemory() : null,
    onAbort: function (reason) {
      isAborted = true;
      rpcFailAll();
      // the reason can be an Error (for example a failed wasm instantiate)
      const message = reason?.message ?? String(reason);
      msg({ verb: 'signal.abort', args: ['abort', message, lastStack, null] });
    },
    onExit: function (code) {
      isAborted = true;
      const callstack = new Error().stack.toString();
      msg({
        verb: 'signal.abort',
        args: ['abort', 'exit(' + code + ')', callstack, null],
      });
    },
  };
};

// Get the memory to be used by wasm. (Only used in multi-thread mode)
// Because we have a weird OOM issue on iOS, we need to try some values
// See: https://github.com/emscripten-core/emscripten/issues/19144
//      https://github.com/godotengine/godot/issues/70621
const getWasmMemory = () => {
  let minBytes = 128 * 1024 * 1024;
  let maxBytes = 4096 * 1024 * 1024;
  let stepBytes = 128 * 1024 * 1024;
  while (maxBytes > minBytes) {
    try {
      const wasmMemory = new WebAssembly.Memory({
        initial: minBytes / 65536,
        maximum: maxBytes / 65536,
        shared: true,
      });
      return wasmMemory;
    } catch (e) {
      maxBytes -= stepBytes;
      continue; // retry
    }
  }
  throw new Error('Cannot allocate WebAssembly.Memory');
};

//////////////////////////////////////////////////////////////
// MODEL FILES
//////////////////////////////////////////////////////////////

// name -> { size, blob }. The worker has the blob only without async read, see _wllama_js_file_read_sync
const fsFiles = {};

// Called from EM_JS stub in cpp/wllama-patch.cpp, returns -1 if there is no such file
const _wllama_js_file_size = (path) =>
  fsFiles[_stripModelsPrefix(path)]?.size ?? -1;

//////////////////////////////////////////////////////////////
// ASYNC FILE READ
//////////////////////////////////////////////////////////////

let isAwaitReading = false;
let pendingReadPromise = null;
let pendingReadResolve = null;
let pendingReadReject = null;

const _stripModelsPrefix = (path) => path.replace(/^\\/?models\\//, '');

// reads are split in chunks of READ_CHUNK at most (postMessage cannot send an ArrayBuffer bigger than 2GB).
// Each chunk is a new ArrayBuffer, garbage once copied to the heap: small chunks keep that garbage small while loading.
// llama.cpp uploads the weights to the GPU and to rpc workers in reads of 1MB, one round trip to the main thread each,
// so sequential reads get a read-ahead that grows (8 times the read, then 4 times more each time) up to READ_CHUNK; other reads (small tensors, the loader jumps between them) get only what they ask for
const READ_CHUNK = 8 * 1024 * 1024;
let readAhead = null; // { name, offset, bytes }: the rest of the last chunk
let seqName = null; // the next sequential read is name at seqNext
let seqNext = -1;
let seqWindow = 0;

// Files of the OPFS cache are read with a sync access handle, straight into the heap: no Blob, no round trip to the main thread
// (12-25x faster on Android). It is opened when needed and closed after each wasm call, so the cache can change the file in between
const opfsFiles = {}; // name -> { path (in OPFS), size, access, failed }

// returns the number of bytes read, or -1 to read the Blob instead
const opfsRead = async (name, offset, req_size, out_ptr) => {
  const f = opfsFiles[name];
  if (!f || f.failed) return -1;
  try {
    if (!f.access) {
      let dir = await navigator.storage.getDirectory();
      for (const d of f.path.slice(0, -1))
        dir = await dir.getDirectoryHandle(d);
      const handle = await dir.getFileHandle(f.path[f.path.length - 1]);
      f.access = await handle.createSyncAccessHandle({ mode: 'read-only' });
      if (f.access.getSize() !== f.size) {
        throw new Error('the file in the cache changed');
      }
      if (!f.used) {
        f.used = true;
        msg({
          verb: 'console.debug',
          args: [\`Reading \${name} with an OPFS sync access handle\`],
        });
      }
    }
    return f.access.read(getHeapU8().subarray(out_ptr, out_ptr + req_size), {
      at: offset,
    });
  } catch (err) {
    // for example: another tab has the file open, or the browser does not have sync access handles
    f.failed = true;
    msg({
      verb: 'console.warn',
      args: [
        \`Cannot read \${name} with an OPFS sync access handle, reading the Blob instead: \${err}\`,
      ],
    });
    return -1;
  }
};

const opfsCloseAll = () => {
  for (const f of Object.values(opfsFiles)) {
    if (f.access) {
      try {
        f.access.close();
      } catch {}
      f.access = null;
    }
  }
};

// Called from EM_ASYNC_JS stub in cpp/wllama-patch.cpp (path is already a JS string)
const _wllama_js_file_read = async (path, offset, req_size, out_ptr) => {
  const name = _stripModelsPrefix(path);
  const n = await opfsRead(name, offset, req_size, out_ptr);
  if (n >= 0) return n;
  let total = 0;
  while (total < req_size) {
    const pos = offset + total;
    const left = req_size - total;
    const ra = readAhead;
    if (
      ra &&
      ra.name === name &&
      pos >= ra.offset &&
      pos < ra.offset + ra.bytes.length
    ) {
      const start = pos - ra.offset;
      const n = Math.min(left, ra.bytes.length - start);
      getHeapU8().set(ra.bytes.subarray(start, start + n), out_ptr + total);
      total += n;
      seqName = name;
      seqNext = pos + n;
      continue;
    }
    const sequential = name === seqName && pos === seqNext;
    seqWindow = sequential ? Math.max(seqWindow * 4, left * 8) : 0;
    const size = Math.min(READ_CHUNK, Math.max(left, seqWindow));
    const bytes = await readFileBytes(name, pos, size);
    const n = Math.min(left, bytes.length);
    getHeapU8().set(bytes.subarray(0, n), out_ptr + total);
    total += n;
    readAhead = bytes.length > n ? { name, offset: pos, bytes } : null;
    seqName = name;
    seqNext = pos + n;
    if (n < left && bytes.length < size) break; // end of file
  }
  return total;
};

const readFileBytes = async (name, offset, req_size) => {
  pendingReadPromise = new Promise((res, rej) => {
    pendingReadResolve = res;
    pendingReadReject = rej;
  });
  isAwaitReading = true;

  postMessage({ verb: 'fs.read_req', args: [name, offset, req_size] });

  let data;
  try {
    data = await pendingReadPromise;
  } finally {
    isAwaitReading = false;
    pendingReadPromise = null; // do not keep the read buffer alive
    pendingReadResolve = null;
    pendingReadReject = null;
  }
  return new Uint8Array(data);
};

// Called from EM_JS stub in cpp/wllama-patch.cpp. Without async read (no JSPI, not compat), the wasm cannot wait for the main thread,
// so the worker reads the Blob itself. Returns the number of bytes read, or -1 on error
const _wllama_js_file_read_sync = (path, offset, req_size, out_ptr) => {
  const name = _stripModelsPrefix(path);
  try {
    const reader = new FileReaderSync();
    const blob = fsFiles[name].blob;
    let total = 0;
    while (total < req_size) {
      const pos = offset + total;
      const size = Math.min(READ_CHUNK, req_size - total);
      const bytes = new Uint8Array(
        reader.readAsArrayBuffer(blob.slice(pos, pos + size))
      );
      getHeapU8().set(bytes, out_ptr + total);
      total += bytes.length;
      if (bytes.length < size) break; // end of file
    }
    return total;
  } catch (err) {
    msg({ verb: 'console.error', args: [\`Cannot read \${name}: \${err}\`] });
    return -1;
  }
};

//////////////////////////////////////////////////////////////
// MAIN CODE
//////////////////////////////////////////////////////////////

const callWrapper = (name, ret, args, isAsync) => {
  const fn = Module.cwrap(
    name,
    ret,
    args,
    isAsync ? { async: true } : undefined
  );
  return async (action, req) => {
    // console.log(\`Calling \${name} with action:\`, action, 'and req:', req);
    let result;
    try {
      if (args.length === 2) {
        result = isAsync ? await fn(action, req) : fn(action, req);
      } else {
        result = fn();
      }
    } catch (ex) {
      console.error(ex);
      throw ex;
    }
    return result;
  };
};

// re-entering the wasm while a call is suspended (JSPI / asyncify) corrupts its state, so only one call runs at a time and the rest wait in the queue
let wasmCallBusy = false;
const wasmCallQueue = [];

const runWasmCall = async (callbackId, fn) => {
  if (isAborted) {
    // the wasm is dead, fail fast instead of calling into it
    msg({ callbackId, err: 'wllama has crashed, please reload the module' });
    return;
  }
  if (wasmCallBusy) {
    wasmCallQueue.push({ callbackId, fn });
    return;
  }
  wasmCallBusy = true;
  try {
    await fn();
  } finally {
    opfsCloseAll();
    wasmCallBusy = false;
    if (isAborted) {
      // do not touch the wasm again after it aborted; the main thread already rejected the queued tasks
      wasmCallQueue.length = 0;
    } else {
      const next = wasmCallQueue.shift();
      if (next) runWasmCall(next.callbackId, next.fn);
    }
  }
};

const runAction = async (data) => {
  const { args, callbackId } = data;
  const argAction = args[0];
  const argEncodedMsg = args[1];
  try {
    // >>> 0: a wasm32 pointer above 2GB arrives as a negative number
    const inputPtr = (await wllamaMalloc(argEncodedMsg.byteLength, 0)) >>> 0;
    // copy data to wasm heap
    const inputBuffer = new Uint8Array(
      getHeapU8().buffer,
      Number(inputPtr),
      argEncodedMsg.byteLength
    );
    inputBuffer.set(argEncodedMsg, 0);
    const outputPtr = (await wllamaAction(argAction, inputPtr)) >>> 0;
    if (!Number(outputPtr)) {
      msg({
        callbackId,
        err: \`Action "\${argAction}" failed, see the native log\`,
      });
      return;
    }
    // length of output buffer is written at the first 4 bytes of input buffer
    const outputLen = new Uint32Array(
      getHeapU8().buffer,
      Number(inputPtr),
      1
    )[0];
    // copy the output buffer to JS heap
    const outputBuffer = new Uint8Array(outputLen);
    const outputSrcView = new Uint8Array(
      getHeapU8().buffer,
      Number(outputPtr),
      outputLen
    );
    outputBuffer.set(outputSrcView, 0); // copy it
    msg({ callbackId, result: outputBuffer }, [outputBuffer.buffer]);
  } catch (err) {
    handleError(err);
  }
};

function handleError(err) {
  // If WASM already aborted, onAbort already sent signal.abort; skip to avoid
  // re-reporting the resulting WebAssembly.RuntimeError as a JS exception.
  if (isAborted) return;

  const message = err ? err.message || String(err) : 'Unknown error';
  const stack = err ? err.stack || String(err) : '';
  msg({
    verb: 'signal.abort',
    args: ['exception', message, stack, err],
  });
}

onmessage = async (e) => {
  if (!e.data) return;
  const { verb, args, callbackId } = e.data;

  // fs.read_res arrives while wasm is JSPI-suspended; resolve the pending promise.
  if (verb === 'fs.read_res') {
    if (pendingReadResolve) {
      pendingReadResolve(args[0]);
    }
    return;
  }

  // Guard: while awaiting a file read, reject any other incoming task.
  if (isAwaitReading) {
    if (callbackId) {
      msg({
        callbackId,
        err: 'Worker is suspended waiting for file data (JSPI)',
      });
    }
    return;
  }

  if (!callbackId) {
    msg({ verb: 'console.error', args: ['callbackId is required', e.data] });
    return;
  }

  if (verb === 'module.init') {
    const argMainScriptBlob = args[0];
    const argUseAsyncFile = args[1];
    const argWasmModule = args[2];
    const argRpc = args[3]; // { env, channels } of the rpc workers
    try {
      Module = getWModuleConfig(argMainScriptBlob, argWasmModule);
      if (argRpc) {
        rpcSetChannels(argRpc.channels);
        // ggml-rpc does its I/O in a thread per server: send the channels to the pthread workers, and add one thread per server (the exception to the pool size rule, see README-dev.md)
        const BaseWorker = self.Worker;
        self.Worker = class extends BaseWorker {
          constructor(...a) {
            super(...a);
            this.postMessage({ cmd: 'wllamaRpc', channels: argRpc.channels });
          }
        };
        if (Module.pthreadPoolSize) {
          Module.pthreadPoolSize += argRpc.channels.length;
        }
      }
      Module.preRun = () => {
        if (argUseAsyncFile) {
          Module.ENV['USE_ASYNC_FILE'] = '1';
        }
        Object.assign(Module.ENV, argRpc?.env ?? {});
      };
      Module.onRuntimeInitialized = () => {
        // async call once module is ready
        // init cwrap
        const pointer = 'number';
        // TODO: note sure why emscripten cannot bind if there is only 1 argument
        wllamaMalloc = callWrapper('wllama_malloc', pointer, [
          'number',
          pointer,
        ]);
        wllamaStart = callWrapper('wllama_start', 'string', [], true);
        wllamaAction = callWrapper(
          'wllama_action',
          pointer,
          ['string', pointer],
          true
        );
        wllamaExit = callWrapper('wllama_exit', 'string', []);
        wllamaDebug = callWrapper('wllama_debug', 'string', []);
        wllamaRpcServe = Module.cwrap(
          'wllama_rpc_serve',
          null,
          ['number', 'number'],
          { async: true }
        );
        msg({ callbackId, result: null });
      };
      wModuleInit();
    } catch (err) {
      handleError(err);
    }
    return;
  }

  if (verb === 'fs.add') {
    const [argFilename, argSize, argBlob, argOpfsPath] = args;
    fsFiles[argFilename] = { size: argSize, blob: argBlob };
    if (argOpfsPath) {
      opfsFiles[argFilename] = {
        path: argOpfsPath,
        size: argSize,
        access: null,
        failed: false,
      };
    }
    msg({ callbackId, result: null });
    return;
  }

  // rpc worker: serve the CPU backend to the main wasm, this call never returns
  if (verb === 'rpc.serve') {
    const [port, nThreads] = args;
    msg({ callbackId, result: null });
    wllamaRpcServe(port, nThreads).catch((err) => {
      rpcFailAll();
      handleError(err);
    });
    return;
  }

  if (verb === 'wllama.start') {
    await runWasmCall(callbackId, async () => {
      try {
        const result = await wllamaStart();
        msg({ callbackId, result });
      } catch (err) {
        handleError(err);
      }
    });
    return;
  }

  if (verb === 'wllama.action') {
    await runWasmCall(callbackId, () => runAction(e.data));
    return;
  }

  if (verb === 'wllama.exit') {
    await runWasmCall(callbackId, async () => {
      try {
        const result = await wllamaExit();
        msg({ callbackId, result });
      } catch (err) {
        handleError(err);
      }
    });
    return;
  }

  if (verb === 'wllama.debug') {
    await runWasmCall(callbackId, async () => {
      try {
        const result = await wllamaDebug();
        msg({ callbackId, result });
      } catch (err) {
        handleError(err);
      }
    });
    return;
  }
};
`,tn=`let accessHandle;
let fileHandler;
let writePos = 0;
let abortController = new AbortController();

// keep the first \`offset\` bytes, the next writes go after them
async function openFile(filename, offset = 0) {
  const opfsRoot = await navigator.storage.getDirectory();
  const cacheDir = await opfsRoot.getDirectoryHandle('cache', { create: true });
  fileHandler = await cacheDir.getFileHandle(filename, { create: true });
  accessHandle = await fileHandler.createSyncAccessHandle();
  accessHandle.truncate(offset);
  writePos = offset;
}

async function writeFile(buf) {
  await writeFileAt(buf, writePos);
  writePos += buf.byteLength;
}

async function writeFileAt(buf, pos) {
  let n;
  try {
    n = accessHandle.write(buf, { at: pos });
  } catch (e) {
    // iOS Safari can close the handle in the middle of a download, open a new one and try once more
    if (e?.name !== 'InvalidStateError') throw e;
    accessHandle = await fileHandler.createSyncAccessHandle();
    n = accessHandle.write(buf, { at: pos });
  }
  // Chrome stops a file at 2000MB in an incognito window, the write returns a wrong count instead of throwing
  if (n !== buf.byteLength) {
    throw new DOMException(
      \`Cannot write past \${pos} bytes, the storage is full\`,
      'QuotaExceededError'
    );
  }
}

async function closeFile() {
  accessHandle.flush();
  accessHandle.close();
}

async function writeTextFile(filename, str) {
  await openFile(filename);
  await writeFile(new TextEncoder().encode(str));
  await closeFile();
}

const throttled = (func, delay) => {
  let lastRun = 0;
  return (...args) => {
    const now = Date.now();
    if (now - lastRun > delay) {
      lastRun = now;
      func.apply(null, args);
    }
  };
};

const assertNonNull = (val) => {
  if (val === null || val === undefined) {
    throw new Error('OPFS Worker: Assertion failed');
  }
};

// respond to main thread
const resOK = () => postMessage({ ok: true });
const resProgress = (loaded, total) =>
  postMessage({ progress: { loaded, total } });
const resErr = (err) => postMessage({ err });

onmessage = async (e) => {
  try {
    if (!e.data) return;

    /**
     * @param {Object} e.data
     *
     * Fine-control FS actions:
     * - { action: 'open', filename: 'string', offset: number }
     * - { action: 'write', buf: ArrayBuffer }
     * - { action: 'close' }
     *
     * Simple write API:
     * - { action: 'write-simple', filename: 'string', buf: ArrayBuffer }
     *
     * Download API:
     * - { action: 'download', url: 'string', filename: 'string', options: Object, metadataFileName: 'string' }
     * - { action: 'download-abort' }
     */
    const {
      action,
      filename,
      buf,
      url,
      options,
      metadataFileName,
      metadataAdditional,
    } = e.data;

    if (action === 'open') {
      assertNonNull(filename);
      await openFile(filename, e.data.offset ?? 0);
      return resOK();
    } else if (action === 'write') {
      assertNonNull(buf);
      await writeFile(buf);
      return resOK();
    } else if (action === 'write-at') {
      assertNonNull(buf);
      await writeFileAt(buf, e.data.pos);
      return resOK();
    } else if (action === 'close') {
      await closeFile();
      return resOK();
    } else if (action === 'write-simple') {
      assertNonNull(filename);
      assertNonNull(buf);
      await openFile(filename);
      await writeFile(buf);
      await closeFile();
      return resOK();
    } else if (action === 'download') {
      assertNonNull(url);
      assertNonNull(filename);
      assertNonNull(metadataFileName);
      assertNonNull(options);
      assertNonNull(options.aborted);
      abortController = new AbortController();
      if (options.aborted) abortController.abort();
      const response = await fetch(url, {
        ...options,
        signal: abortController.signal,
      });
      const contentLength = response.headers.get('content-length');
      const etag = (response.headers.get('etag') || '').replace(
        /[^A-Za-z0-9]/g,
        ''
      );
      const total = parseInt(contentLength, 10);
      const reader = response.body.getReader();
      await openFile(filename);
      let loaded = 0;
      const throttledProgress = throttled(resProgress, 100);
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        loaded += value.byteLength;
        await writeFile(value);
        throttledProgress(loaded, total);
      }
      resProgress(total, total); // 100% done
      await closeFile();
      // make sure this is in-sync with CacheEntryMetadata
      await writeTextFile(
        metadataFileName,
        JSON.stringify({
          originalURL: url,
          originalSize: total,
          etag,
          ...metadataAdditional,
        })
      );
      return resOK();
    } else if (action === 'download-abort') {
      if (abortController) {
        abortController.abort();
      }
      return;
    }

    throw new Error('OPFS Worker: Invalid action', e.data);
  } catch (err) {
    return resErr(err);
  }
};
`,nn=`// Firefox resolves WebGPU promises (onSubmittedWorkDone, mapAsync) only on a 100 ms timer: https://bugzilla.mozilla.org/show_bug.cgi?id=1870699
// A read back of a WebGPU canvas makes Firefox poll the device at once, and the poll also resolves our pending promises.
// So after each wait starts, we draw a 1x1 WebGPU canvas into a 2D canvas. See "Patches" in README-dev.md
(() => {
  if (
    typeof GPUAdapter === 'undefined' ||
    !/Firefox\\//.test(navigator.userAgent)
  ) {
    return;
  }

  let device = null;
  let gpuCanvas = null;
  let gpuCtx = null;
  let ctx2d = null;

  const requestDevice = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = async function (...args) {
    device = await requestDevice.apply(this, args);
    return device;
  };

  const poll = () => {
    if (!device) {
      return;
    }
    try {
      if (!gpuCanvas) {
        gpuCanvas = new OffscreenCanvas(1, 1);
        gpuCtx = gpuCanvas.getContext('webgpu');
        gpuCtx.configure({
          device,
          format: navigator.gpu.getPreferredCanvasFormat(),
          alphaMode: 'opaque',
        });
        ctx2d = new OffscreenCanvas(1, 1).getContext('2d');
      }
      // without new work on the canvas, Firefox gives the last frame and does not poll
      const encoder = device.createCommandEncoder();
      encoder
        .beginRenderPass({
          colorAttachments: [
            {
              view: gpuCtx.getCurrentTexture().createView(),
              loadOp: 'clear',
              storeOp: 'store',
            },
          ],
        })
        .end();
      device.queue.submit([encoder.finish()]);
      ctx2d.drawImage(gpuCanvas, 0, 0);
    } catch (e) {
      // stop polling, the waits use the 100 ms timer again
      console.warn('wllama: WebGPU poll patch disabled:', e);
      device = null;
    }
  };

  const onSubmittedWorkDone = GPUQueue.prototype.onSubmittedWorkDone;
  GPUQueue.prototype.onSubmittedWorkDone = function (...args) {
    const promise = onSubmittedWorkDone.apply(this, args);
    poll();
    return promise;
  };

  const mapAsync = GPUBuffer.prototype.mapAsync;
  GPUBuffer.prototype.mapAsync = function (...args) {
    const promise = mapAsync.apply(this, args);
    poll();
    return promise;
  };
})();
`,ze=`// transport for ggml-rpc between wasm instances, see cpp/wllama-rpc-transport.cpp
// this code runs in the main worker and in the pthread workers: on the client, ggml-rpc does its I/O in its own thread

// a channel links the client wasm to one server wasm, see cpp/wllama-rpc-transport.cpp
// int32 header: connection id, closed connection id, head and tail of the client->server and server->client rings,
// accepted connection id, and a flag set when the server is gone
const RPC_CONN = 0;
const RPC_CLOSED = 1;
const RPC_RING_IDX = [2, 3, 4, 5];
const RPC_ACCEPTED = 6;
const RPC_FAILED = 7;
const RPC_HEADER_BYTES = 64;
const RPC_WAIT_MS = 100;
const rpcChannels = {}; // port -> channel

// main worker: Module.wasmMemory; pthread worker: the emscripten global wasmMemory
const rpcHeapU8 = () =>
  new Uint8Array(
    (typeof wasmMemory !== 'undefined' ? wasmMemory : Module.wasmMemory).buffer
  );

const rpcSetChannels = (channels) => {
  for (const { port, sab, role } of channels) {
    const cap = (sab.byteLength - RPC_HEADER_BYTES) / 2; // power of 2
    const c2s = {
      head: 2,
      tail: 3,
      data: new Uint8Array(sab, RPC_HEADER_BYTES, cap),
    };
    const s2c = {
      head: 4,
      tail: 5,
      data: new Uint8Array(sab, RPC_HEADER_BYTES + cap, cap),
    };
    rpcChannels[port] = {
      hdr: new Int32Array(sab, 0, RPC_HEADER_BYTES / 4),
      cap,
      tx: role === 'client' ? c2s : s2c,
      rx: role === 'client' ? s2c : c2s,
      served: 0,
    };
  }
};

const rpcIsOpen = (ch, conn) =>
  Atomics.load(ch.hdr, RPC_CONN) === conn &&
  Atomics.load(ch.hdr, RPC_CLOSED) !== conn &&
  Atomics.load(ch.hdr, RPC_FAILED) === 0;

const rpcWakeAll = (hdr) => {
  for (const i of [RPC_CONN, ...RPC_RING_IDX, RPC_ACCEPTED]) {
    Atomics.notify(hdr, i);
  }
};

const _wllama_rpc_has = (port) => (rpcChannels[port] ? 1 : 0);

// server: wait for the next connection from the client
// the previous connection is done here, so the rings are reset here and not by the client:
// otherwise the server could still read the new connection's data for the previous one
const _wllama_rpc_accept = (port) => {
  const ch = rpcChannels[port];
  if (!ch) return 0;
  while (true) {
    const conn = Atomics.load(ch.hdr, RPC_CONN);
    if (conn > ch.served) {
      ch.served = conn;
      for (const i of RPC_RING_IDX) Atomics.store(ch.hdr, i, 0);
      Atomics.store(ch.hdr, RPC_ACCEPTED, conn);
      Atomics.notify(ch.hdr, RPC_ACCEPTED);
      return conn;
    }
    Atomics.wait(ch.hdr, RPC_CONN, conn, RPC_WAIT_MS);
  }
};

// client: start a new connection, and wait for the server to accept it (it resets the rings)
const _wllama_rpc_connect = (port) => {
  const ch = rpcChannels[port];
  if (!ch) return 0;
  const conn = Atomics.add(ch.hdr, RPC_CONN, 1) + 1;
  // the server can be waiting for data of the previous connection
  rpcWakeAll(ch.hdr);
  while (true) {
    if (Atomics.load(ch.hdr, RPC_FAILED) !== 0) return 0;
    const accepted = Atomics.load(ch.hdr, RPC_ACCEPTED);
    // a newer connection was accepted: this one is already closed
    if (accepted >= conn) return accepted === conn ? conn : 0;
    Atomics.wait(ch.hdr, RPC_ACCEPTED, accepted, RPC_WAIT_MS);
  }
};

// head and tail count bytes and wrap at 2^31, (head - tail) | 0 is still the used size
const _wllama_rpc_send = (port, conn, ptr, size) => {
  const ch = rpcChannels[port];
  const { hdr, cap, tx } = ch;
  let done = 0;
  while (done < size) {
    if (!rpcIsOpen(ch, conn)) return 0;
    const head = Atomics.load(hdr, tx.head);
    const tail = Atomics.load(hdr, tx.tail);
    const free = cap - ((head - tail) | 0);
    if (free === 0) {
      Atomics.wait(hdr, tx.tail, tail, RPC_WAIT_MS);
      continue;
    }
    const pos = head & (cap - 1);
    const n = Math.min(free, size - done, cap - pos);
    tx.data.set(rpcHeapU8().subarray(ptr + done, ptr + done + n), pos);
    Atomics.store(hdr, tx.head, (head + n) | 0);
    Atomics.notify(hdr, tx.head);
    done += n;
  }
  return 1;
};

const _wllama_rpc_recv = (port, conn, ptr, size) => {
  const ch = rpcChannels[port];
  const { hdr, cap, rx } = ch;
  let done = 0;
  while (done < size) {
    const head = Atomics.load(hdr, rx.head);
    const tail = Atomics.load(hdr, rx.tail);
    const used = (head - tail) | 0;
    if (used === 0) {
      if (!rpcIsOpen(ch, conn)) return 0;
      Atomics.wait(hdr, rx.head, head, RPC_WAIT_MS);
      continue;
    }
    const pos = tail & (cap - 1);
    const n = Math.min(used, size - done, cap - pos);
    rpcHeapU8().set(rx.data.subarray(pos, pos + n), ptr + done);
    Atomics.store(hdr, rx.tail, (tail + n) | 0);
    Atomics.notify(hdr, rx.tail);
    done += n;
  }
  return 1;
};

const _wllama_rpc_close = (port, conn) => {
  const ch = rpcChannels[port];
  if (!ch) return;
  Atomics.store(ch.hdr, RPC_CLOSED, conn);
  rpcWakeAll(ch.hdr);
};

// server: the wasm failed, so the client fails its pending and next calls instead of waiting forever
const rpcFailAll = () => {
  for (const ch of Object.values(rpcChannels)) {
    Atomics.store(ch.hdr, RPC_FAILED, 1);
    rpcWakeAll(ch.hdr);
  }
};

// pthread workers get the channels as their first message, see the Worker wrapper in llama-cpp.js
self.addEventListener('message', (e) => {
  if (e.data?.cmd === 'wllamaRpc') {
    rpcSetChannels(e.data.channels);
    e.stopImmediatePropagation();
  }
});
`,ft=new WeakMap,rn=t=>ft.get(t),sn=class{isSupported(){var t;return typeof navigator<"u"&&"storage"in navigator&&!!((t=navigator.storage)!=null&&t.getDirectory)}read(t){return c(this,null,function*(){try{let n=yield(yield(yield re()).getFileHandle(t)).getFile();return ft.set(n,[mt,t]),n}catch{return null}})}write(t,e,r,n=0){return c(this,null,function*(){let s=yield We(t,n),a=e.getReader();try{for(;;){let{done:l,value:o}=yield a.read();if(l)break;yield s.write(o)}}finally{yield s.close()}})}canWriteAt(){return!0}openWriter(t,e){return c(this,null,function*(){let r=yield We(t,e),n=Promise.resolve(),s=a=>n=n.then(a,a);return{write:(a,l)=>s(()=>r.writeAt(a,l)),close:()=>s(()=>r.close())}})}getSize(t){return c(this,null,function*(){try{return(yield(yield(yield re()).getFileHandle(t)).getFile()).size}catch{return-1}})}list(){return c(this,null,function*(){let t=yield re(),e=[];try{for(var r=Xe(t.entries()),n,s,a;n=!(s=yield r.next()).done;n=!1){let[l,o]=s.value;if(o.kind==="file"){let i=yield o.getFile();e.push({key:l,size:i.size})}}}catch(l){a=[l]}finally{try{n&&(s=r.return)&&(yield s.call(r))}finally{if(a)throw a[0]}}return e})}delete(t){return c(this,null,function*(){try{yield(yield re()).removeEntry(t)}catch(e){if(e?.name!=="NotFoundError")throw e}})}},mt="cache";function re(){return c(this,null,function*(){return(yield navigator.storage.getDirectory()).getDirectoryHandle(mt,{create:!0})})}function We(t,e){return c(this,null,function*(){let r=ht(tn),n,s;r.onmessage=l=>{l.data.ok?n(null):l.data.err&&s(l.data.err)},r.onerror=l=>{var o;return s?.((o=l.message)!=null?o:l)};let a=l=>new Promise((o,i)=>{n=o,s=i,r.postMessage(l,dt()?void 0:{transfer:"buf"in l&&l.buf?[l.buf.buffer]:[]})});return yield a({action:"open",filename:t,offset:e}),{write:l=>a({action:"write",buf:l}),writeAt:(l,o)=>a({action:"write-at",buf:o,pos:l}),close:()=>c(this,null,function*(){yield a({action:"close"}),r.terminate()})}})}var an="fs.read_req",Ge="wllama_js",ln=`
if (!WebAssembly.Suspending) {
  // JSPI not available - stubs that keep the import/export tables valid.
  // Suspending wraps imports: identity is fine since async imports won't be called.
  WebAssembly.Suspending = function (fn) {
    // console.log(fn.toString());
    return fn;
  };
  // promising wraps exports: must return a Promise so ccall's ret.then() works.
  WebAssembly.promising = function (fn) {
    return function (...args) {
      try {
        return Promise.resolve(fn(...args));
      } catch (e) {
        return Promise.reject(e);
      }
    };
  };
}
`,_e=class{constructor(t,e,r,n){h(this,"resources"),h(this,"logger"),h(this,"suppressNativeLog"),h(this,"taskQueue",[]),h(this,"taskId",1),h(this,"resultQueue",[]),h(this,"busy",!1),h(this,"exited",!1),h(this,"failure"),h(this,"exitCtrl",new AbortController),h(this,"worker"),h(this,"multiThread"),h(this,"nbThread"),h(this,"useAsyncFile"),h(this,"fileBlobs",new Map),this.resources=t,this.nbThread=e,this.multiThread=e>0,this.logger=n,this.suppressNativeLog=r,this.useAsyncFile=Ne(t.compat)}compileWasm(){return c(this,null,function*(){let t=this.resources.wasmPath,e=()=>fetch(t,{credentials:"same-origin",signal:this.exitCtrl.signal});if(typeof WebAssembly.compileStreaming=="function")try{return yield WebAssembly.compileStreaming(e())}catch(n){this.throwIfExited(),this.logger.warn(`wasm streaming compile failed: ${n}; falling back to ArrayBuffer instantiation`)}let r=yield e();if(!r.ok)throw new Error(`Failed to fetch wasm from ${t}`);return yield WebAssembly.compile(yield r.arrayBuffer())})}getModuleCode(t){return c(this,null,function*(){let e;if(this.resources.jsPath)if(this.resources.jsPath.code)e=this.resources.jsPath.code;else if(ce(this.resources.jsPath)){let r=yield fetch(this.resources.jsPath,{signal:this.exitCtrl.signal});if(!r.ok)throw new Error(`Failed to fetch worker code from ${this.resources.jsPath}`);e=yield r.text()}else throw new Error("No JS code provided for worker");else return this.getEmbeddedModuleCode(t);return e.includes("var Module")?e:(this.logger.warn('The worker JS has no emscripten code, using the JS embedded in the wasm file. The "worker" option of setCompat() is no longer needed.'),this.getEmbeddedModuleCode(t))})}getEmbeddedModuleCode(t){let e=WebAssembly.Module.customSections(t,Ge);if(e.length===0)throw new Error(`The wasm file "${this.resources.wasmPath}" does not contain the JS code ("${Ge}" section). Make sure the wasm file comes from the same version of wllama.`);return new TextDecoder().decode(e[0])}throwIfExited(){if(this.exited)throw new b("The model was unloaded","model_not_loaded")}moduleInit(t,e){return c(this,null,function*(){let r,n;try{r=yield this.compileWasm(),n=ln+(yield this.getModuleCode(r))}catch(i){throw this.throwIfExited(),i}this.throwIfExited(),this.resources.noWebGPU&&(n='try{Object.defineProperty(WorkerNavigator.prototype,"gpu",{get:()=>({requestAdapter:async()=>null})});}catch(e){}'+n);let s=n.replace("var Module","var ___Module");if(!this.resources.noWebGPU){for(let[i,u]of[["pipeline.getBindGroupLayout(groupIndex)","wbGPU.layout(pipeline,groupIndex)"],["device.createBindGroup(desc)","wbGPU.bind(device,desc)"],["device.createBuffer(desc)","wbGPU.buffer(device,desc)"],["queue.writeBuffer(buffer,bufferOffset,subarray,0,size)","wbGPU.write(queue,buffer,bufferOffset,subarray,size)"],["queue.submit(cmds)","wbGPU.submit(queue,cmds)"],["queue.onSubmittedWorkDone()","wbGPU.wait(queue)"],["device.createCommandEncoder(desc)","wbGPU.encoder(device,desc)"],["commandEncoder.beginComputePass(desc)","wbGPU.begin(commandEncoder,desc)"],["commandEncoder.copyBufferToBuffer(src,srcOffset,dst,dstOffset,size)","wbGPU.copy(commandEncoder,src,srcOffset,dst,dstOffset,size)"],["commandEncoder.finish()","wbGPU.finish(commandEncoder)"],["buffer.mapAsync(mode,offset,size)","wbGPU.map(buffer,mode,offset,size)"],["buffer.getMappedRange(offset,size)","wbGPU.mapped(buffer).getMappedRange(offset,size)"],["buffer.unmap()","wbGPU.unmap(buffer)"],["buffer.destroy()","wbGPU.destroy(buffer)"]])s=s.replace(i,u);s=`const wbGPU=(function(){const U=new WeakMap,h=[];let y=0;function B(e,r){if(e.layout!==r.layout||e.entries.length!==r.entries.length)return!1;for(let n=0;n<e.entries.length;n++){const t=e.entries[n],u=r.entries[n];if(t.binding!==u.binding||!t.resource.buffer||t.resource.buffer!==u.resource.buffer||t.resource.offset!==u.resource.offset||t.resource.size!==u.resource.size)return!1}return!0}const p=new WeakMap;let l;function g(){if(!l)return;const{queue:e,buffer:r,bytes:n,start:t,end:u}=l;l=null,e.writeBuffer(r,t,n,t,u-t)}let s,a,o,m,c,d;function f(){m&&c.unmap(),m=null}function P(e){const{device:r,src:n,offset:t,size:u}=o;if(r.queue!==e||!(n.usage&GPUBufferUsage.COPY_SRC))return;(!c||c.size!==u)&&(c?.destroy(),c=r.createBuffer({size:u,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST}));const i=r.createCommandEncoder();i.copyBufferToBuffer(n,t,c,0,u),e.submit([i.finish()]),m=c.mapAsync(GPUMapMode.READ,0,u).then(()=>!0,()=>!1)}return{layout(e,r){if(r!==0)return e.getBindGroupLayout(r);let n=U.get(e);return n||(n=e.getBindGroupLayout(r),U.set(e,n)),n},bind(e,r){if(y>=2048)return e.createBindGroup(r);const n=y++,t=h[n];if(t&&t.device===e&&B(t.desc,r))return t.group;const u=e.createBindGroup(r);return h[n]={device:e,desc:r,group:u},u},buffer(e,r){const n=e.createBuffer(r);return!r.mappedAtCreation&&r.size<=65536&&r.usage===(GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST)&&p.set(n,new Uint8Array(r.size)),n},write(e,r,n,t,u){f(),a=null;const i=p.get(r);if(!i||u!==t.byteLength||!u||n<0||n+u>i.length||(n|u)&3)return g(),p.delete(r),e.writeBuffer(r,n,t,0,u);l&&(l.buffer!==r||l.queue!==e)&&g(),i.set(t,n),l?(l.start=Math.min(l.start,n),l.end=Math.max(l.end,n+u)):l={queue:e,buffer:r,bytes:i,start:n,end:n+u}},encoder(e,r){const n=e.createCommandEncoder(r);return(s||a)&&f(),s={device:e,encoder:n},n},begin(e,r){return s=null,f(),e.beginComputePass(r)},copy(e,r,n,t,u,i){p.has(t)&&(g(),p.delete(t)),s?.encoder===e&&!s.src&&u===0&&t.usage===(GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST)&&i>=32768&&i<=1048576&&i<=t.size&&n>=0&&n+i<=r.size&&!((n|i)&3)?Object.assign(s,{src:r,offset:n,dst:t,size:i}):(s=null,f()),e.copyBufferToBuffer(r,n,t,u,i)},finish(e){const r=e.finish();return s?.encoder===e&&s.src?s.command=r:s=null,r},submit(e,r){g(),a&&f(),a=r.length===1&&s?.command===r[0]?s:null,s=null,m&&(!a||a.device!==o.device||a.src!==o.src||a.offset!==o.offset||a.dst!==o.dst||a.size!==o.size||e!==o.device.queue)&&f(),e.submit(r)},wait(e){if(g(),f(),a=s=null,o&&!d)try{P(e)}catch{o=null}return e.onSubmittedWorkDone()},async map(e,r,n,t){y=0,g(),o=a?.dst===e&&r===GPUMapMode.READ&&n===0&&t===a.size?a:null,a=null;const u=m;if(u&&o&&await u&&u===m){m=null,d=e;return}return f(),e.mapAsync(r,n,t)},mapped(e){return d===e?c:e},unmap(e){if(d!==e)return e.unmap();d=null,c.unmap()},destroy(e){g(),f(),e===d&&this.unmap(e),(e===o?.src||e===o?.dst)&&(o=null,d||(c?.destroy(),c=null)),a=s=null,h.length=y=0,p.delete(e),e.destroy()}}})();
`+s}let a={pathConfig:{"wllama.wasm":this.resources.wasmPath},nbThread:this.nbThread,compat:this.resources.compat},l=[`const RUN_OPTIONS = ${JSON.stringify(a)};`,nn,`function wModuleInit() { ${s}; return Module; }`,ze,en].join(`;

`);this.worker=ht(l),this.worker.onmessage=this.onRecvMsg.bind(this),this.worker.onerror=i=>{let u=typeof i.message=="string"&&i.message?i.message:"Wllama worker failed";this.abort(u,""),this.logger.error(i)};let o=yield this.pushTask({verb:"module.init",args:[new Blob([ze,`;
`,n],{type:"text/javascript"}),this.useAsyncFile,r,e],callbackId:this.taskId++});for(let i of t)yield this.fileAdd(i.name,i.blob.size,this.useAsyncFile?void 0:i.blob,this.useAsyncFile?rn(i.blob):void 0),this.useAsyncFile&&this.fileBlobs.set(i.name,i.blob);return o})}wllamaStart(){return c(this,null,function*(){let t=yield this.pushTask({verb:"wllama.start",args:[],callbackId:this.taskId++});return this.parseResult(t)})}wllamaAction(t,e){return c(this,null,function*(){let r=Bt(e),n=yield this.pushTask({verb:"wllama.action",args:[t,r],callbackId:this.taskId++}),s=Gt(n);if(s._name==="erro_evt")throw new b(s.message,"inference_error");return s})}wllamaExit(){return c(this,null,function*(){this.worker&&this.worker.terminate(),this.exited=!0,this.exitCtrl.abort(),this.rejectAll(new b("The model was unloaded","model_not_loaded"))})}rpcServe(t,e){return c(this,null,function*(){yield this.pushTask({verb:"rpc.serve",args:[t,e],callbackId:this.taskId++})})}wllamaDebug(){return c(this,null,function*(){let t=yield this.pushTask({verb:"wllama.debug",args:[],callbackId:this.taskId++});return JSON.parse(t)})}fileAdd(t,e,r,n){return c(this,null,function*(){yield this.pushTask({verb:"fs.add",args:[t,e,r,n],callbackId:this.taskId++})})}fileReadResponse(t,e,r){return c(this,null,function*(){try{let n=this.fileBlobs.get(t);if(!n)throw new Error(`blob not found for name="${t}"`);let a=yield n.slice(e,e+r).arrayBuffer();this.worker.postMessage({verb:"fs.read_res",args:[a]},{transfer:[a]})}catch(n){this.logger.error("fileReadResponse failed, terminating worker:",n),this.abort(`File read failed: ${n}`,n.stack||"")}})}parseResult(t){let e=JSON.parse(t);if(e&&e.error)throw new Ve("Unknown error, please see console.log","");return e}pushTask(t,e){return new Promise((r,n)=>{if(this.exited){n(new b("The model was unloaded","model_not_loaded"));return}if(this.failure){n(this.failure);return}this.taskQueue.push({resolve:r,reject:n,param:t,buffers:e}),this.runTaskLoop()})}runTaskLoop(){return c(this,null,function*(){var t;if(!this.busy){for(this.busy=!0;;){let e=this.taskQueue.shift();if(!e)break;this.resultQueue.push(e),this.worker.postMessage(e.param,dt()?void 0:{transfer:(t=e.buffers)!=null?t:[]})}this.busy=!1}})}onRecvMsg(t){if(!t.data)return;let{verb:e,args:r}=t.data;if(e&&e.startsWith("console.")){if(this.suppressNativeLog)return;e.endsWith("debug")&&this.logger.debug(...r),e.endsWith("log")&&this.logger.log(...r),e.endsWith("warn")&&this.logger.warn(...r),e.endsWith("error")&&this.logger.error(...r);return}else if(e==="signal.abort"){let[l,o,i,u]=r,_=(typeof o=="string"?o:typeof o?.message=="string"?o.message:"Wllama runtime aborted").replace("Build with -sASSERTIONS for more info.",""),y=typeof i=="string"?i:"";l==="abort"&&(_=`(ABORT) ${_}`,y=y.replace(/\|/g,`
`)),this.abort(_,y,l!=="exception");try{u&&this.logger.error(u),this.logger.error(`Stack trace (${l}):
`+y)}catch{}return}if(e===an){let[l,o,i]=r;this.fileReadResponse(l,o,i).catch(()=>{});return}let{callbackId:n,result:s,err:a}=t.data;if(n){let l=this.resultQueue.findIndex(o=>o.param.callbackId===n);if(l!==-1){let o=this.resultQueue.splice(l,1)[0];a?o.reject(a):o.resolve(s)}else this.logger.error(`Cannot find waiting task with callbackId = ${n}`)}}abort(t,e,r=!0){var n,s;let a=new Ve(t.length==0?"(unknown error)":t,e);r&&((n=this.worker)==null||n.terminate(),this.worker=void 0,(s=this.failure)!=null||(this.failure=a)),this.rejectAll(a)}rejectAll(t){for(this.busy=!1;this.resultQueue.length>0;){let e=this.resultQueue.pop();if(!e)break;e.reject(t)}for(;this.taskQueue.length>0;){let e=this.taskQueue.pop();if(!e)break;e.reject(t)}}},Me="https://huggingface.co",on=["Q4_K_M","Q8_0"];function cn(t,e){return c(this,null,function*(){var r;let n=`${Me}/api/models/${t}/tree/main?recursive=true`,s={Accept:"application/json"};e&&(s.Authorization=`Bearer ${e}`);let a=yield fetch(n,{headers:s});if(!a.ok){let l=a.statusText;try{l=(r=(yield a.json()).error)!=null?r:l}catch{}throw new Error(`HF API error (${a.status}): ${l}`)}return a.json()})}function ge(t,e){let r=e.match(/^(.+)-(\d{5})-of-(\d{5})\.gguf$/i);if(!r)return e;let n=`${r[1]}-00001-of-${r[3]}.gguf`;return t.some(s=>s.path===n)?n:e}function Be(t,e,r){let n=t.filter(s=>{if(s.type!=="file"||!s.path.toLowerCase().endsWith(".gguf"))return!1;let a=s.path.toLowerCase().includes("mmproj");return r?a:!a});if(n.length===0)return null;if(e){let s=e.toUpperCase(),a=n.find(l=>l.path.toUpperCase().includes(s));return a?ge(n,a.path):null}for(let s of on){let a=n.find(l=>l.path.toUpperCase().includes(s));if(a)return ge(n,a.path)}return ge(n,n[0].path)}function un(t){return c(this,null,function*(){let{repo:e,file:r,quant:n,mmprojFile:s,mmprojQuant:a,hfToken:l}=t,i=!r||a!==void 0&&!s?yield cn(e,l):[],u=r??Be(i,n,!1);if(!u)throw new Error(`No GGUF file found in repo "${e}"`);let f={url:`${Me}/${e}/resolve/main/${u}`};if(s||a!==void 0){let _=s??Be(i,a,!0);_&&(f.mmprojUrl=`${Me}/${e}/resolve/main/${_}`)}if(l){let _=new URLSearchParams({token:l});f.url+=`?${_}`,f.mmprojUrl&&(f.mmprojUrl+=`?${_}`)}return f})}function dn(t,e,r){return c(this,null,function*(){if(r?.throwIfAborted(),!t.includes("/resolve/"))return;let n=t.replace("/resolve/","/raw/");try{let a=(yield fetch(n,{headers:e,signal:r??null}).then(l=>l.text())).match(/^oid sha256:([0-9a-f]{64})$/m);return a?a[1]:void 0}catch{r?.throwIfAborted();return}})}function be(t){return{algorithm:"SHA-256",value:t}}var hn=class{constructor(){h(this,"notAllowed",!1)}isSupported(){var t;return!this.notAllowed&&typeof navigator<"u"&&typeof((t=navigator.crossOriginStorage)==null?void 0:t.getFileHandle)=="function"}read(t){return c(this,null,function*(){try{return(yield navigator.crossOriginStorage.getFileHandle(be(t))).getFile()}catch(e){return this.checkNotAllowed(e),null}})}write(t,e){return c(this,null,function*(){let n=yield(yield navigator.crossOriginStorage.getFileHandle(be(t),{create:!0,origins:"*"}).catch(a=>{throw this.checkNotAllowed(a),a})).createWritable(),s=e.getReader();try{for(;;){let{done:a,value:l}=yield s.read();if(a)break;yield n.write(l)}}finally{yield n.close()}})}getSize(t){return c(this,null,function*(){try{return(yield(yield navigator.crossOriginStorage.getFileHandle(be(t))).getFile()).size}catch(e){return this.checkNotAllowed(e),-1}})}checkNotAllowed(t){t?.name==="NotAllowedError"&&(this.notAllowed=!0)}list(){return c(this,null,function*(){throw new Error("not implemented")})}delete(t){return c(this,null,function*(){throw new Error("not implemented")})}},fn=class{constructor(){h(this,"cos",new hn),h(this,"priv",new sn)}isSupported(){return this.priv.isSupported()}read(t,e){return c(this,null,function*(){if(e?.sha256&&this.cos.isSupported()){let r=yield this.cos.read(e.sha256);if(r)return r}return this.priv.read(t)})}write(t,e,r,n=0){return c(this,null,function*(){if(r?.sha256&&this.cos.isSupported()){if(n>0)throw new Error("COS backend cannot write at an offset");try{yield this.cos.write(r.sha256,e);return}catch(s){if(this.cos.isSupported())throw s}}yield this.priv.write(t,e,void 0,n)})}canWriteAt(t){return!(t?.sha256&&this.cos.isSupported())}openWriter(t,e,r){if(!this.canWriteAt(r))throw new Error("COS backend cannot write at an offset");return this.priv.openWriter(t,e)}getSize(t,e){return c(this,null,function*(){if(e?.sha256&&this.cos.isSupported()){let r=yield this.cos.getSize(e.sha256);if(r!==-1)return r}return this.priv.getSize(t)})}list(){return c(this,null,function*(){return this.priv.list()})}delete(t){return c(this,null,function*(){return this.priv.delete(t)})}},H="__metadata__",ee="__partial__",mn=5,pn=4,ye={partsMinSize:64*1024*1024,partSize:32*1024*1024,savePrefixEvery:256*1024*1024},_n="polyfill_for_older_version";function se(t){if(t&&t.sha256)return{sha256:t.sha256}}var gn=class{constructor(t=[new fn]){h(this,"sb");for(let e of t)if(e.isSupported()){this.sb=e;return}throw new Error("No supported storage backend found")}getNameFromURL(t){return c(this,null,function*(){return ve(t,"")})}write(t,e,r){return c(this,null,function*(){yield this.sb.write(t,e),yield this.writeMetadata(t,r)})}download(t){return c(this,arguments,function*(e,r={}){var n,s,a,l,o,i,u,f,_,y,p,d,m,A,g,M,I,L,F,J,D;(n=r.signal)==null||n.throwIfAborted();let U=yield ve(e,""),j=yield dn(e,(s=r.headers)!=null?s:{},r.signal),z=j?{sha256:j}:void 0,C=0,W="",S=yield this.sb.getSize(U,z),P=(o=(l=(a=this.sb).canWriteAt)==null?void 0:l.call(a,z))!=null?o:!1;if(S!==-1){let $=yield this.readMetadata(U);if($?.originalURL===e&&$.originalSize===S){let O=k(k({},$),(i=r.metadataAdditional)!=null?i:{});JSON.stringify(O)!==JSON.stringify($)&&(yield this.writeMetadata(U,O));return}let N=$?null:yield this.readMetadata(`${ee}${U}`),K=Math.min((u=N?.contiguous)!=null?u:S,S);if(P&&N?.originalURL===e&&Je(N.etag)&&K<N.originalSize)C=K,W=N.etag;else{let O=yield fetch(e,k(k({method:"HEAD"},r.headers?{headers:r.headers}:{}),r.signal?{signal:r.signal}:{})),B=parseInt((f=O.headers.get("content-length"))!=null?f:"0",10),ne=He(O.headers.get("etag")),de=N?.contiguous===void 0||N.contiguous===B;if(B>0&&B===S&&de){(_=r.signal)==null||_.throwIfAborted(),yield this.writeMetadata(U,k({originalURL:e,originalSize:B,etag:ne,sha256:j},(y=r.metadataAdditional)!=null?y:{}));return}(p=r.signal)==null||p.throwIfAborted(),yield this.sb.delete(U),yield this.sb.delete(`${H}${U}`)}}let G=(d=r.retries)!=null?d:mn,T=r.progressCallback,E=0,v=0,w=0,R=C,x=C>0,V=C,ue=P,yt=$e(r.headers);for(;;){let $=!1;try{let N=yield fetch(e,k({headers:k(k({},yt),C>0||ue?{Range:`bytes=${C}-`}:{})},r.signal?{signal:r.signal}:{}));if(N.status===416&&C>0){C=0,x=!1;continue}if(!N.ok||!N.body)throw new je(`Failed to fetch ${e}: HTTP ${N.status}`);let K=(m=N.headers.get("etag"))!=null?m:"",O=we(N);if(C>0){if(!(N.status===206&&K===W&&O?.start===C)&&(C=0,x=!1,N.status===206)){yield N.body.cancel();continue}}else if(N.status===206&&!O){if(yield N.body.cancel(),!ue)throw new Error(`A partial response that cannot be checked: ${e}`);ue=!1;continue}else if(N.status===206&&O&&O.start!==0)throw yield N.body.cancel(),new Error(`Wrong range from the server: ${e}`);W=K,E=N.status===206?(A=O?.total)!=null?A:0:parseInt((g=N.headers.get("content-length"))!=null?g:"0",10),x=P&&Je(W)&&E>0,x&&C===0&&(yield this.sb.delete(U),yield this.writeMetadata(`${ee}${U}`,{originalURL:e,originalSize:E,etag:W})),v=C;let B=(M=r.connections)!=null?M:pn;if(x&&N.status===206&&B>1&&E-C>=ye.partsMinSize&&this.sb.openWriter){let Q=0;if(yield this.downloadParts({url:e,fileKey:U,hint:z,response:N,offset:C,total:E,etag:W,connections:B,options:r,onBytes:X=>{v+=X;let Z=Date.now();T&&Z-Q>100&&(Q=Z,T({loaded:v,total:E}))},onPrefix:X=>V=X}),T?.({loaded:v,total:E}),v<E)throw new Error(`Incomplete download: ${v} of ${E} bytes`);break}let ne=0,de=new TransformStream({transform(Q,X){if(v+=Q.byteLength,T){let Z=Date.now();Z-ne>100&&(ne=Z,T({loaded:v,total:E}))}X.enqueue(Q)},flush(){T?.({loaded:v,total:E||v})}});if((I=r.signal)==null||I.throwIfAborted(),$=!0,yield this.sb.write(U,N.body.pipeThrough(de),z,C),E>0&&v<E)throw new Error(`Incomplete download: ${v} of ${E} bytes`);break}catch(N){if(N instanceof je||((L=r.signal)==null?void 0:L.aborted)||N?.name==="QuotaExceededError"||N?.name==="NoModificationAllowedError")throw N;let O=x?yield this.sb.getSize(U,z):0,B=Math.min(O,$?v:V);if(V=B,B>R?(w=0,R=B):w++,G===0||w>G)throw N;C=Math.max(B,0),w>0&&(yield $t(1e3*At(2,w-1)),(F=r.signal)==null||F.throwIfAborted())}}let Ce=k({originalURL:e,originalSize:E||v,etag:He(W)},(J=r.metadataAdditional)!=null?J:{});j&&(Ce.sha256=j),(D=r.signal)==null||D.throwIfAborted(),yield this.writeMetadata(U,Ce),yield this.sb.delete(`${H}${ee}${U}`)})}downloadParts(t){return c(this,null,function*(){var e,r,n,s;let{url:a,fileKey:l,offset:o,total:i,etag:u}=t,f=ye.partSize,_=Math.ceil((i-o)/f),y=S=>[o+S*f,Math.min(i,o+(S+1)*f)],p=Promise.resolve(),d=S=>p=p.then(()=>this.writeMetadata(`${ee}${l}`,{originalURL:a,originalSize:i,etag:u,contiguous:S}));yield d(o),t.onPrefix(o);let m=yield this.sb.openWriter(l,o,t.hint),A=new AbortController,g=()=>A.abort();(e=t.options.signal)==null||e.addEventListener("abort",g);let M=new Array(_).fill(!1),I=0,L=o,F=S=>c(this,null,function*(){for(M[S]=!0;I<_&&M[I];)I++;let P=Math.min(i,o+I*f);t.onPrefix(P),P-L>=ye.savePrefixEvery&&(L=P,yield d(P))}),J=(S,P,G)=>c(this,null,function*(){let T=S.getReader(),E=()=>T.cancel().catch(()=>{});A.signal.addEventListener("abort",E);let v=P;try{for(;v<G;){let{done:w,value:R}=yield T.read();if(w&&A.signal.aborted)throw new DOMException("Aborted","AbortError");if(w)throw new Error(`Incomplete part: ${v} of ${G} bytes`);let x=Math.min(R.byteLength,G-v);yield m.write(v,R.subarray(0,x)),v+=x,t.onBytes(x)}}finally{A.signal.removeEventListener("abort",E),T.cancel().catch(()=>{})}}),D=1,U=()=>c(this,null,function*(){for(var S,P,G,T;D<_;){let E=D++,[v,w]=y(E),R=yield fetch(a,{headers:q(k({},$e(t.options.headers)),{Range:`bytes=${v}-${w-1}`}),signal:A.signal});if(R.status!==206||!R.body||((S=R.headers.get("etag"))!=null?S:"")!==u||((P=we(R))==null?void 0:P.start)!==v||((G=we(R))==null?void 0:G.total)!==i)throw(T=R.body)==null||T.cancel().catch(()=>{}),new Error(`The file changed on the server or the range is not supported: ${a}`);yield J(R.body,v,w),yield F(E)}}),z=[c(this,null,function*(){yield J(t.response.body,...y(0)),yield F(0),yield U()}),...Array.from({length:t.connections-1},U)].map(S=>S.catch(P=>{throw A.abort(),P})),C=yield Promise.allSettled(z);(r=t.options.signal)==null||r.removeEventListener("abort",g),yield m.close();let W=C.flatMap(S=>S.status==="rejected"?[S.reason]:[]);if(W.length>0)throw(n=t.options.signal)!=null&&n.aborted?t.options.signal.reason:(s=W.find(S=>S?.name!=="AbortError"))!=null?s:W[0]})}open(t){return c(this,null,function*(){let e=se(yield this.getMetadata(t)),r=yield this.sb.read(t,e);if(r)return r;let n=yield ve(t,""),s=se(yield this.getMetadata(n));return this.sb.read(n,s)})}getSize(t){return c(this,null,function*(){let e=se(yield this.getMetadata(t));return this.sb.getSize(t,e)})}getMetadata(t){return c(this,null,function*(){let e=yield this.readMetadata(t);if(e)return e;let r=yield this.sb.getSize(t);return r>0?{etag:_n,originalSize:r,originalURL:""}:null})}readMetadata(t){return c(this,null,function*(){let e=yield this.sb.read(`${H}${t}`);if(!e)return null;try{return yield new Response(e).json()}catch{return null}})}list(){return c(this,null,function*(){let t=yield this.sb.list(),e={};for(let{key:n}of t)if(n.startsWith(H)){let s=yield this.sb.read(n);if(s){let a=yield new Response(s).json().catch(()=>null);e[n.slice(H.length)]=a}}let r=[];for(let{key:n,size:s}of t)n.startsWith(H)||r.push({name:n,size:s,metadata:e[n]||{originalSize:s,originalURL:"",etag:""}});for(let[n,s]of Object.entries(e)){let a=se(s);if(!a||r.some(o=>o.name===n))continue;let l=yield this.sb.getSize(n,a);l!==-1&&r.push({name:n,size:l,metadata:s})}return r})}clear(){return c(this,null,function*(){yield this.deleteMany(()=>!0)})}delete(t){return c(this,null,function*(){let e=yield this.getNameFromURL(t);yield this.deleteMany(r=>r.name===t||r.name===e)})}deleteMany(t){return c(this,null,function*(){let e=yield this.list();for(let r of e)t(r)&&(yield this.sb.delete(r.name),yield this.sb.delete(`${H}${r.name}`),yield this.sb.delete(`${H}${ee}${r.name}`))})}writeMetadata(t,e){return c(this,null,function*(){let r=new Blob([JSON.stringify(e)],{type:"text/plain"});yield this.sb.write(`${H}${t}`,r.stream())})}},pt=gn,je=class extends Error{};function $e(t){return Object.fromEntries(Object.entries(t??{}).filter(([e])=>e.toLowerCase()!=="range"))}function He(t){return(t||"").replace(/[^A-Za-z0-9]/g,"")}function Je(t){return!!t&&!t.startsWith("W/")}function we(t){var e;let r=/^bytes (\d+)-\d+\/(\d+|\*)$/.exec((e=t.headers.get("content-range"))!=null?e:"");return r?{start:parseInt(r[1],10),total:r[2]==="*"?0:parseInt(r[2],10)}:null}function ve(t,e){return c(this,null,function*(){let r=yield crypto.subtle.digest("SHA-1",new TextEncoder().encode(t)),s=Array.from(new Uint8Array(r)).map(a=>a.toString(16).padStart(2,"0")).join("");return`${e}${s}_${t.split("/").pop()}`})}var bn=3;var Ee=class{constructor(t,e,r,n,s={}){h(this,"modelManager"),h(this,"url"),h(this,"mmprojUrl"),h(this,"draftUrl"),h(this,"loraUrls"),h(this,"size"),h(this,"files");var a;this.modelManager=t,this.url=e,this.mmprojUrl=r,this.draftUrl=s.draftUrl,this.loraUrls=(a=s.loraUrls)!=null?a:[],n?(this.files=this.getAllFiles(n),this.size=he(this.files.map(l=>l.metadata.originalSize))):(this.files=[],this.size=0)}open(){return c(this,null,function*(){if(this.size===-1)throw new b("Model is deleted from the cache; Call ModelManager.downloadModel to re-download the model","load_error");let t=[];for(let e of this.files){let r=yield this.modelManager.cacheManager.open(e.name);if(!r)throw new Error(`Failed to open file ${e.name}; Hint: the model may be invalid, please refresh it`);t.push(r)}return t})}validate(){let t=this.getAllUrls().length;if(this.size===-1)return"deleted";if(this.size<16||this.files.length!==t)return"invalid";for(let e of this.files)if(!e.metadata||e.metadata.originalSize!==e.size)return"invalid";return"valid"}refresh(){return c(this,arguments,function*(t={}){var e;let r=this.getAllUrls(),n=r.map((u,f)=>({url:u,index:f}));this.modelManager.logger.debug("Downloading model files:",r);let s=(e=this.modelManager.params.parallelDownloads)!=null?e:bn,a=yield this.getTotalDownloadSize(r,t),l=[],o=()=>c(this,null,function*(){for(;n.length>0;){let u=n.shift();if(!u)break;yield this.modelManager.cacheManager.download(u.url,q(k({},t),{metadataAdditional:{originalURL:u.url,mmprojURL:this.mmprojUrl,draftURL:this.draftUrl,loraURLs:this.loraUrls.length?this.loraUrls:void 0},progressCallback:({loaded:f})=>{var _;l[u.index]=f,(_=t.progressCallback)==null||_.call(t,{loaded:he(l),total:a})}}))}}),i=[];for(let u=0;u<s;u++)i.push(o()),l.push(0);if(yield Promise.all(i),this.files=this.getAllFiles(yield this.modelManager.cacheManager.list()),this.files.length!==r.length)throw new Error(`Model file not found after download: ${this.url}`);this.size=this.files.reduce((u,f)=>u+f.metadata.originalSize,0)})}remove(){return c(this,null,function*(){this.files=this.getAllFiles(yield this.modelManager.cacheManager.list()),yield this.modelManager.cacheManager.deleteMany(t=>!!this.files.find(e=>e.name===t.name)),this.size=-1})}getAllUrls(){let t=[..._t.parseModelUrl(this.url)];return this.mmprojUrl&&t.push(this.mmprojUrl),this.draftUrl&&t.push(this.draftUrl),t.push(...this.loraUrls),[...new Set(t)]}getAllFiles(t){let e=[];for(let r of this.getAllUrls()){let n=t.find(s=>s.metadata.originalURL===r);n&&e.push(n)}return e}getTotalDownloadSize(t){return c(this,arguments,function*(e,r={}){var n;(n=r.signal)==null||n.throwIfAborted();let a=(yield Promise.all(e.map(l=>fetch(l,k(k({method:"HEAD"},r.headers?{headers:r.headers}:{}),r.signal?{signal:r.signal}:{}))))).map(l=>Number(l.headers.get("content-length")||"0"));return he(a)})}},_t=class gt{constructor(e={}){h(this,"cacheManager"),h(this,"params"),h(this,"logger"),this.cacheManager=e.cacheManager||new pt,this.params=e,this.logger=e.logger||console}static parseModelUrl(e){var r;if(Array.isArray(e))return e;let n=/-(\d{5})-of-(\d{5})\.gguf(?:\?.*)?$/,s=e.match(/\.gguf(\?.*)?$/),a=(r=s?.[1])!=null?r:"",l=e.match(n);if(!l)return[e];let o=e.replace(n,""),i=l[2];return Array.from({length:Number(i)},(f,_)=>(_+1).toString().padStart(5,"0")).map(f=>`${o}-${f}-of-${i}.gguf${a}`)}getModels(){return c(this,arguments,function*(e={}){var r;let n=yield this.cacheManager.list(),s=[];for(let a of n){if(!a.metadata.originalURL)continue;let l=gt.parseModelUrl(a.metadata.originalURL),o=a.metadata.mmprojURL,i=l.length===1||l[0]===a.metadata.originalURL,u=a.metadata.originalURL===a.metadata.draftURL||!!((r=a.metadata.loraURLs)!=null&&r.includes(a.metadata.originalURL));i&&!u&&s.push(new Ee(this,a.metadata.originalURL,o,n,{draftUrl:a.metadata.draftURL,loraUrls:a.metadata.loraURLs}))}return e.includeInvalid||(s=s.filter(a=>a.validate()==="valid")),s})}downloadModel(e){return c(this,arguments,function*(r,n={}){let s=ce(r)?{url:r}:r;if(!Qt(s.url))throw new b(`Invalid model URL: ${s.url}; URL must ends with ".gguf"`,"download_error");let a=new Ee(this,s.url,s.mmprojUrl,void 0,{draftUrl:s.draftUrl,loraUrls:s.loraUrls});return a.validate()!=="valid"&&(yield a.refresh(n)),a})}getModelOrDownload(e){return c(this,arguments,function*(r,n={}){var s;let a=yield this.getModels(),l=(i,u)=>i.length===u.length&&i.every((f,_)=>f===u[_]),o=a.find(i=>{var u;return i.url===r.url&&i.mmprojUrl===r.mmprojUrl&&i.draftUrl===r.draftUrl&&l(i.loraUrls,(u=r.loraUrls)!=null?u:[])});return o?((s=n.progressCallback)==null||s.call(n,{loaded:o.size,total:o.size}),o):this.downloadModel(r,n)})}clear(){return c(this,null,function*(){yield this.cacheManager.clear()})}};var Ye={wasm:"https://cdn.jsdelivr.net/npm/@wllama/wllama-compat@4.1.0/wasm/wllama.wasm"},Nn=q(k({},console),{debug:()=>{}}),b=class extends Error{constructor(t,e="unknown_error"){super(t),h(this,"type"),this.type=e}},ae=class extends Error{constructor(){super("Operation aborted"),h(this,"name","AbortError")}},Ve=class extends Error{constructor(t,e){super(t),h(this,"name","RuntimeError"),h(this,"stack"),this.stack=e}},yn=t=>{let e=new Int16Array(t.length);for(let s=0;s<t.length;s++)e[s]=Math.max(-1,Math.min(1,t[s]))*32767;let r=new Uint8Array(e.buffer),n="";for(let s=0;s<r.length;s+=32768)n+=String.fromCharCode(...r.subarray(s,s+32768));return btoa(n)};var wn=8,vn=20,kn=class{constructor(t,e){this.proxy=t,this.reqId=e,h(this,"closed",!1),h(this,"pending",[]),h(this,"wakeUp",()=>{}),h(this,"sent",!1)}send(t){return c(this,null,function*(){if(!(yield this.proxy.wllamaAction("realtime_send",{_name:"rtsd_req",req_id:this.reqId,data_json:JSON.stringify(t)})).success)throw new b("Realtime session is closed","inference_error");this.sent=!0,this.wakeUp()})}appendAudio(t){return c(this,null,function*(){yield this.send({type:"input_audio_buffer.append",audio:yn(t)})})}events(){return Se(this,null,function*(){let t=0;for(;this.pending.length>0||!this.closed;){if(this.pending.length>0){yield this.pending.shift();continue}let e=yield new Y(this.proxy.wllamaAction("get_result",{_name:"gres_req",req_id:this.reqId}));e.has_more||(this.closed=!0),this.sent&&(this.sent=!1,t=0),e.data_json?(t=0,this.pending.push(...JSON.parse(e.data_json))):++t>wn&&(yield new Y(new Promise(r=>{let n=setTimeout(r,vn);this.wakeUp=()=>{clearTimeout(n),r()}})))}})}close(){return c(this,null,function*(){this.closed||(this.closed=!0,this.pending=[],this.wakeUp(),yield this.proxy.wllamaAction("cancel",{_name:"cncl_req",req_id:this.reqId}))})}},xe=class le{constructor(e,r={}){h(this,"cacheManager"),h(this,"modelManager"),h(this,"compat",null),h(this,"proxy",null),h(this,"rpcWorkers",[]),h(this,"exitCount",0),h(this,"config"),h(this,"pathConfig"),h(this,"useMultiThread",!1),h(this,"nbThreads",1),h(this,"useEmbeddings",!1),h(this,"useRerank",!1),h(this,"loadedContextInfo",null),h(this,"seed"),h(this,"bosToken",-1),h(this,"eosToken",-1),h(this,"eotToken",-1),h(this,"eogTokens",new Set),h(this,"addBosToken",!1),h(this,"addEosToken",!1),h(this,"mediaMarker"),h(this,"chatTemplate"),h(this,"metadata"),h(this,"hasEncoder",!1),h(this,"decoderStartToken",-1),h(this,"chatTemplateKwargs",{});var n,s,a;if(Vt(),!e)throw new b("AssetsPathConfig is required");this.pathConfig=e,this.config=r,this.cacheManager=(n=r.cacheManager)!=null?n:new pt,this.modelManager=(a=r.modelManager)!=null?a:new _t({cacheManager:this.cacheManager,logger:(s=r.logger)!=null?s:console,parallelDownloads:r.parallelDownloads,allowOffline:r.allowOffline}),this.setCompat("default")}logger(){var e;return(e=this.config.logger)!=null?e:console}checkModelLoaded(){if(!this.isModelLoaded())throw new b("loadModel() is not yet called","model_not_loaded")}static getLibllamaVersion(){return pe}setCompat(e,r){this.compat=e==="default"?Ye:e}isModelLoaded(){return!!this.proxy&&!!this.metadata}getBOS(){return this.bosToken}getEOS(){return this.eosToken}getEOT(){return this.eotToken}isTokenEOG(e){return e===this.eosToken||e===this.eotToken||this.eogTokens.has(e)}getDecoderStartToken(){return this.decoderStartToken}getModelMetadata(){return this.checkModelLoaded(),this.metadata}isMultithread(){return this.checkModelLoaded(),this.useMultiThread}getNumThreads(){return this.checkModelLoaded(),this.useMultiThread?this.nbThreads:1}isEncoderDecoderArchitecture(){return this.checkModelLoaded(),this.hasEncoder}mustAddBosToken(){return this.checkModelLoaded(),this.addBosToken}mustAddEosToken(){return this.checkModelLoaded(),this.addEosToken}getChatTemplate(){var e;return this.checkModelLoaded(),(e=this.chatTemplate)!=null?e:null}isSupportWebGPU(){return Oe()}loadModelFromUrl(e){return c(this,arguments,function*(r,n={}){var s;let a=ce(r)?{url:r}:r,o=((s=n.useCache)!=null?s:!0)?yield this.modelManager.getModelOrDownload(a,n):yield this.modelManager.downloadModel(a,n);return yield this.loadModel(o,n)})}loadModelFromHF(e){return c(this,arguments,function*(r,n={}){let s=yield un(r);return yield this.loadModelFromUrl(s,n)})}loadModel(e){return c(this,arguments,function*(r,n={}){var s,a,l,o,i,u,f,_,y,p,d,m,A;let g;if(r instanceof Ee){let w=r;g=yield w.open();let R=w.draftUrl?w.files.findIndex(x=>x.metadata.originalURL===w.draftUrl):-1;if(R>=0){let[x]=g.splice(R,1);n=q(k({},n),{spec_draft_model:(s=n.spec_draft_model)!=null?s:x})}}else g=[...r];if(g.some(w=>w.size===0))throw new b("Input model (or splits) must be non-empty Blob or File","load_error");if(!this.pathConfig.default)throw new b('"default" is missing from pathConfig',"load_error");if(this.proxy)throw new b("Module is already initialized","load_error");let M=yield De(),I=Math.floor((navigator.hardwareConcurrency||1)/2),L=(a=n.n_threads)!=null?a:I;this.nbThreads=L,this.useMultiThread=M&&L>1;let F=((l=n.lora_adapters)!=null?l:[]).map(w=>k({},w)),J=F.flatMap(w=>w.blob?[w.blob]:[]),D;try{D=yield Ht(g,n.spec_draft_model instanceof Blob?n.spec_draft_model:void 0,J)}catch(w){throw new b(w.message,"load_error")}let U=0,j=[...F.map(w=>{var R;let x=w.blob?`/models/${D.loras[U++].name}`:w.path;if(!x)throw new b("A LoRA adapter needs a path or a blob","load_error");return{path:x,scale:(R=w.scale)!=null?R:1}}),...D.loras.slice(J.length).map(w=>({path:`/models/${w.name}`,scale:1}))],z=this.getWorkerResources();n.n_gpu_layers===0?z.noWebGPU=!0:fe()&&Oe()&&(z.compat||ie())&&this.logger().warn("WebGPU on Firefox is slower than on other browsers, due to a Firefox bug (https://bugzilla.mozilla.org/show_bug.cgi?id=1870699). wllama works around most of it, see https://github.com/ngxson/wllama/issues/296");let C=this.pickRpcWorkers(n,z),W=n.rpc_workers===void 0?this.autoRpcMemMax(D.llm,z):void 0;this.proxy=new _e(z,this.useMultiThread?L:0,(o=this.config.suppressNativeLog)!=null?o:!1,this.logger());let S=(i=n.log_level)!=null?i:2;this.config.suppressNativeLog&&(S=9999);let P=this.proxy,G=[],T=()=>c(this,null,function*(){if(this.proxy===P)yield this.exit();else{yield P.wllamaExit();for(let w of G)yield w.wllamaExit()}}),E;try{let w=yield this.startRpcWorkers(C,z,G);yield P.moduleInit(D.all,w),this.logger().debug("Calling wllamaStart...");let R=yield P.wllamaStart();if(!R.success)throw new b(`Error while calling start function, result = ${R}`);if(yield this.checkWasmVersion(R.version),this.logger().debug("Loading model..."),E=yield P.wllamaAction("load",{_name:"load_req",log_level:S,use_mmap:!1,use_mlock:!1,n_gpu_layers:(u=n.n_gpu_layers)!=null?u:99999,token_embd_on_gpu:(f=n.token_embd_on_gpu)!=null?f:!0,moe_cpu:n.moe_cpu,moe_disk:n.moe_disk,moe_cache_mib:n.moe_cache_mib,rpc_mem_max:W,n_ctx:(_=n.n_ctx)!=null?_:1024,n_threads:this.useMultiThread?L:1,n_ctx_auto:!1,mmproj_path:D.mmproj?`/models/${it}`:void 0,model_paths:D.llm.map(x=>`models/${x.name}`),embeddings:n.embeddings,offload_kqv:n.offload_kqv,n_batch:n.n_batch,n_ubatch:n.n_ubatch,n_ctx_checkpoints:n.n_ctx_checkpoints,checkpoint_min_step:n.checkpoint_min_step,pooling_type:n.pooling_type,rope_scaling_type:n.rope_scaling_type,rope_freq_base:n.rope_freq_base,rope_freq_scale:n.rope_freq_scale,yarn_ext_factor:n.yarn_ext_factor,yarn_attn_factor:n.yarn_attn_factor,yarn_beta_fast:n.yarn_beta_fast,yarn_beta_slow:n.yarn_beta_slow,yarn_orig_ctx:n.yarn_orig_ctx,cache_type_k:n.cache_type_k,cache_type_v:n.cache_type_v,n_parallel:(y=n.n_parallel)!=null?y:4,kv_unified:(p=n.kv_unified)!=null?p:!0,flash_attn:n.flash_attn,swa_full:n.swa_full,chat_template:n.chat_template,jinja:n.jinja,reasoning:n.reasoning,image_min_tokens:n.image_min_tokens,image_max_tokens:n.image_max_tokens,warmup:n.warmup,no_kv_offload:n.no_kv_offload,mmproj_offload:n.mmproj_offload,cont_batching:n.cont_batching,n_keep:n.n_keep,ctx_shift:n.ctx_shift,cache_idle_slots:n.cache_idle_slots,n_cache_reuse:n.n_cache_reuse,lora_paths:j.length?j.map(x=>x.path):void 0,lora_scales:j.length?j.map(x=>{var V;return(V=x.scale)!=null?V:1}):void 0,lora_init_without_apply:n.lora_init_without_apply,spec_draft_model:D.draft?`/models/${ct}`:n.spec_draft_model,spec_draft_ngl:n.spec_draft_ngl,spec_draft_n_max:n.spec_draft_n_max,spec_draft_n_min:n.spec_draft_n_min,spec_draft_p_min:n.spec_draft_p_min,spec_draft_threads:n.spec_draft_threads,spec_draft_threads_batch:n.spec_draft_threads_batch,spec_type:(m=n.spec_type)!=null?m:(d=D.draft)==null?void 0:d.spec_type,spec_ngram_simple_size_n:n.spec_ngram_simple_size_n,spec_ngram_simple_size_m:n.spec_ngram_simple_size_m,spec_ngram_simple_min_hits:n.spec_ngram_simple_min_hits,spec_ngram_mod_n_min:n.spec_ngram_mod_n_min,spec_ngram_mod_n_max:n.spec_ngram_mod_n_max,spec_ngram_mod_n_match:n.spec_ngram_mod_n_match,kv_overrides_keys:n.kv_overrides?Object.keys(n.kv_overrides):void 0,kv_overrides_vals:n.kv_overrides?Object.values(n.kv_overrides):void 0,reasoning_budget_tokens:n.reasoning_budget_tokens,reasoning_budget_message:n.reasoning_budget_message,reasoning_format:n.reasoning_format,skip_chat_parsing:n.skip_chat_parsing,prefill_assistant:n.prefill_assistant}),!E.success&&!E.n_rpc_workers)throw new b("Failed to load model","load_error");if(!E.success&&!this.useMultiThread)throw new b(le.RPC_NEEDS_MULTI_THREAD,"load_error")}catch(w){throw yield T(),w}if(!E.success){this.logger().debug(`The model does not fit in one wasm instance, using ${E.n_rpc_workers} rpc workers`);let w=this.exitCount;if(yield T(),this.exitCount!==w+1)throw new b("exit() was called while the model was loading","load_error");return yield this.loadModel(g,q(k({},n),{rpc_workers:E.n_rpc_workers}))}let v=q(k({},E),{metadata:{}});for(let w=0;w<E.metadata_key.length;w++)v.metadata[E.metadata_key[w]]=E.metadata_val[w];this.seed=n.seed,this.bosToken=v.token_bos,this.eosToken=v.token_eos,this.eotToken=v.token_eot,this.useEmbeddings=!!n.embeddings,this.useRerank=n.pooling_type=="rank",this.metadata={hparams:{nVocab:v.n_vocab,nCtxTrain:v.n_ctx_train,nEmbd:v.n_embd,nLayer:v.n_layer},meta:v.metadata},this.hasEncoder=!!v.has_encoder,this.decoderStartToken=v.token_decoder_start,this.addBosToken=v.add_bos_token,this.addEosToken=v.add_eos_token,this.chatTemplate=v.metadata["tokenizer.chat_template"],this.loadedContextInfo=v,this.eogTokens=new Set(v.list_tokens_eog),this.mediaMarker=v.media_marker,this.chatTemplateKwargs=(A=n.default_template_kwargs)!=null?A:{},this.logger().debug({loadedCtxInfo:v})})}getLoadedContextInfo(){if(this.checkModelLoaded(),!this.loadedContextInfo)throw new b("Loaded context info is not available");return k({},this.loadedContextInfo)}createEmbedding(e){return c(this,null,function*(){if(this.checkModelLoaded(),!this.useEmbeddings)throw new b("Embeddings is not enabled. Please set it via LoadModelParams.embeddings");if(e.embd_normalize!==void 0&&(!Number.isInteger(e.embd_normalize)||e.embd_normalize<-1))throw new b("embd_normalize must be an integer >= -1","inference_error");let{input:r,files:n}=this.prepareEmbeddingInput(e.input),s=yield this.proxy.wllamaAction("embedding",{_name:"embd_req",data_json:JSON.stringify(q(k({},e),{input:r})),files:n.map(a=>new Uint8Array(a))});if(!s.success)throw new b(s.message||"Model failed to start inference","inference_error");return yield this.getResponse(e,!1,s.req_id)})}createRerank(e){return c(this,null,function*(){var r,n;if(this.checkModelLoaded(),!this.useEmbeddings||!this.useRerank)throw new b("Rerank is not enabled. Please set it via LoadModelParams: embeddings = true and pooling_type = rank");let s=(r=e.top_n)!=null?r:e.documents.length,a=0,l=[];for(let o=0;o<e.documents.length;o++){let i=yield this.proxy.wllamaAction("rerank",{_name:"rrnk_req",data_json:JSON.stringify({query:e.query,document:e.documents[o]})});if(!i.success)throw new b("Model failed to start reranking","inference_error");let{score:u,tokens_evaluated:f}=yield this.getSingleResult(i.req_id,"reranking");a+=f,l.push({index:o,score:u})}return l.sort((o,i)=>i.score-o.score),{model:(n=this.getModelMetadata().meta["general.name"])!=null?n:"",object:"list",usage:{prompt_tokens:a,total_tokens:a},results:l.slice(0,s).map(({index:o,score:i})=>({index:o,relevance_score:i}))}})}createSystemOne(e){return c(this,null,function*(){this.checkModelLoaded();let r=yield this.proxy.wllamaAction("systemone",{_name:"sys1_req",data_json:JSON.stringify(e)});if(!r.success)throw new b("Model failed to start systemone","inference_error");return yield this.getSingleResult(r.req_id,"systemone")})}createSpeech(e){return c(this,null,function*(){this.checkModelLoaded();let r=this.getSpeechChunks(e,this.proxy);if(e.stream)return r;try{for(var n=Xe(r),s,a,l;s=!(a=yield n.next()).done;s=!1){let o=a.value;if(o.final)return{audio:o.audio,sample_rate:o.sample_rate}}}catch(o){l=[o]}finally{try{s&&(a=n.return)&&(yield a.call(n))}finally{if(l)throw l[0]}}throw new b("No speech result received","inference_error")})}createTranscription(e){return c(this,null,function*(){if(this.checkModelLoaded(),!this.supportInputModality("audio"))throw new b("Audio input is not supported by the loaded model","inference_error");if(e.stream&&e.onData)yield this.createCompletionImpl(e);else return e.stream?yield this.createCompletionGenerator(e):yield this.createCompletionImpl(q(k({},e),{stream:!1}))})}createRealtimeSession(){return c(this,arguments,function*(e={}){this.checkModelLoaded();let r=this.seed!==void 0?{seed:this.seed}:{},n=yield this.proxy.wllamaAction("realtime_start",{_name:"rtst_req",data_json:JSON.stringify(k(k({},r),e))});if(!n.success)throw new b(n.message||"Model failed to start realtime session","inference_error");return new kn(this.proxy,n.req_id)})}createChatCompletion(e){return c(this,null,function*(){var r;if(Object.keys(this.chatTemplateKwargs).length>0&&(e=q(k({},e),{chat_template_kwargs:k(k({},this.chatTemplateKwargs),(r=e.chat_template_kwargs)!=null?r:{})})),e.stream&&e.onData)yield this.createCompletionImpl(e);else return e.stream?yield this.createCompletionGenerator(e):yield this.createCompletionImpl(q(k({},e),{stream:!1}))})}createCompletion(e){return c(this,null,function*(){if(e.stream&&e.onData)yield this.createCompletionImpl(e);else return e.stream?yield this.createCompletionGenerator(e):yield this.createCompletionImpl(q(k({},e),{stream:!1}))})}createCompletionImpl(e){return c(this,null,function*(){this.checkModelLoaded();let r=!!e.stream,n=!!e.messages,s=!!e.file,a={};this.seed!==void 0&&(a.seed=this.seed);let l=[];if(s){let i=e,{file:u}=i,f=Pe(i,["file"]);l=[u];let _={};for(let y of["stream","max_tokens","temperature"])f[y]!==void 0&&(_[y]=String(f[y]));e=k(k({},f),_)}if(n){let i=this.prepareMultimodalInput(e);e=i.params,l=i.files}let o=yield this.proxy.wllamaAction("completion",{_name:"cmpl_req",is_chat:n,is_asr:s,data_json:JSON.stringify(k(k({},e),a)),files:l.map(i=>new Uint8Array(i))});if(!o.success)throw new b("Model failed to start inference","inference_error");return yield this.getResponse(e,r,o.req_id)})}createCompletionGenerator(e){return new Promise(r=>{let n=Xt(s=>{this.createCompletionImpl(q(k({},e),{onData:a=>s(a)})).then(()=>s(void 0,!0)).catch(a=>s(void 0,!1,a))});r(n())})}supportInputModality(e){if(this.checkModelLoaded(),e==="image")return!!this.loadedContextInfo.has_image_input;if(e==="audio")return!!this.loadedContextInfo.has_audio_input;if(e==="video")return!!this.loadedContextInfo.has_video_input;throw new b("Unsupported modality: "+e,"unknown_error")}saveSlotState(e=0){return c(this,null,function*(){this.checkModelLoaded();let r=yield this.proxy.wllamaAction("slot_save",{_name:"slsv_req",id_slot:e});if(!r.success)throw new b(r.message||"Failed to save slot state","inference_error");return r.data})}restoreSlotState(e,r=0){return c(this,null,function*(){this.checkModelLoaded();let n=yield this.proxy.wllamaAction("slot_restore",{_name:"slrs_req",id_slot:r,data:e});if(!n.success)throw new b(n.message||"Failed to restore slot state","inference_error");return n.n_tokens})}tokenize(e){return c(this,arguments,function*(r,n={}){var s,a,l;this.checkModelLoaded();let o=yield this.proxy.wllamaAction("tokenize",{_name:"tokn_req",data_json:JSON.stringify({content:r,add_special:(s=n.addSpecial)!=null?s:!1,parse_special:(a=n.parseSpecial)!=null?a:!0,with_pieces:(l=n.withPieces)!=null?l:!1})});return JSON.parse(o.data_json).tokens})}detokenize(e){return c(this,null,function*(){this.checkModelLoaded();let r=yield this.proxy.wllamaAction("detokenize",{_name:"dtkn_req",data_json:JSON.stringify({tokens:e})});return JSON.parse(r.data_json).content})}exit(){return c(this,null,function*(){this.exitCount++;let e=this.proxy,r=this.rpcWorkers;this.proxy=null,this.rpcWorkers=[],yield e?.wllamaExit();for(let n of r)yield n.wllamaExit()})}pickRpcWorkers(e,r){if(e.rpc_workers!==void 0){let n=e.rpc_workers;if(!Number.isInteger(n)||n<0||n>qe)throw new b(`rpc_workers must be an integer from 0 to ${qe}`,"load_error");if(e.rpc_workers>0&&!this.useMultiThread)throw new b("rpc_workers needs multi-thread, see the Cross-Origin headers in README","load_error");if(e.rpc_workers>0&&!Ne(r.compat))throw new b(le.RPC_NEEDS_ASYNC_READ,"load_error");return e.rpc_workers}return 0}autoRpcMemMax(e,r){let n=e.reduce((s,a)=>s+a.blob.size,0);if(!(n<me.autoMinSize)){if(!Ne(r.compat)){if(n>=Ze.maxFileSize)throw new b(le.RPC_NEEDS_ASYNC_READ,"load_error");return}return this.useMultiThread?me.mainMemMax:me.singleThreadMemMax}}startRpcWorkers(e,r,n){return c(this,null,function*(){var s;if(e<=0)return;let a=16*1024*1024,l=64,o=this.useMultiThread?this.nbThreads:0,i=[];for(let f=0;f<e;f++){let _=5001+f,y=new SharedArrayBuffer(l+2*a),p=new _e(q(k({},r),{noWebGPU:!0}),o,(s=this.config.suppressNativeLog)!=null?s:!1,this.logger());this.rpcWorkers.push(p),n.push(p),yield p.moduleInit([],{env:{},channels:[{port:_,sab:y,role:"server"}]}),yield p.rpcServe(_,Math.max(o,1)),i.push({port:_,sab:y,role:"client"})}return{env:{WLLAMA_RPC_SERVERS:i.map(f=>`127.0.0.1:${f.port}`).join(",")},channels:i}})}testBackendOps(){return c(this,arguments,function*(e=[]){var r;if(!this.pathConfig.default)throw new b('"default" is missing from pathConfig',"load_error");if(!(yield De()))throw new b("Multi-threading is required to run backend ops tests, but it is not supported in the current environment.");let n=new _e(this.getWorkerResources(),0,(r=this.config.suppressNativeLog)!=null?r:!1,this.logger());try{yield n.moduleInit([]);let s=yield n.wllamaStart();if(!s.success)throw new b(`Error while calling start function, result = ${s}`);let a=yield n.wllamaAction("test_backend_ops",{_name:"tbop_req",args:["test-backend-ops",...e]});return{retcode:a.retcode,success:a.success}}finally{yield n.wllamaExit()}})}_getDebugInfo(){return c(this,null,function*(){return this.checkModelLoaded(),yield this.proxy.wllamaDebug()})}jsonDecode(e){try{return JSON.parse(e)}catch{throw this.logger().error("Failed to parse JSON:",e),new b("Failed to parse model output","inference_error")}}replaceMedia(e,r){return e.map(n=>{if(n.type==="text")return n;if(!this.mediaMarker)throw new b("Media marker is undefined","inference_error");return r.push(n.data),{type:"text",text:this.mediaMarker}})}prepareMultimodalInput(e){let r=e.messages,n=[],s=[];for(let a of r)Array.isArray(a.content)?n.push(q(k({},a),{content:this.replaceMedia(a.content,s)})):n.push(a);return{params:q(k({},e),{messages:n}),files:s}}prepareEmbeddingInput(e){let r=[],n=o=>typeof o=="object"&&o!==null&&"type"in o&&(o.type==="text"||o.type==="image"),s=o=>Array.isArray(o)&&o.length>0&&o.every(n),a=o=>{if(o.some(u=>u.type==="text"&&typeof u.text!="string"))throw new b('Text input must contain a string in "text"',"inference_error");let i=this.replaceMedia(o,r).map(u=>u.text).join("");if(i.length===0)throw new b("Input content cannot be empty","inference_error");return i},l=e;if(s(e)?l=a(e):Array.isArray(e)&&e.length>0&&e.every(s)&&(l=e.map(a)),r.length>0&&!this.supportInputModality("image"))throw new b("Image input is not supported by the loaded model","inference_error");return{input:l,files:r}}cancelRequest(e){return c(this,null,function*(){try{yield this.proxy.wllamaAction("cancel",{_name:"cncl_req",req_id:e})}catch(r){this.logger().warn("Failed to cancel request",e,r)}})}getSpeechChunks(e,r){return Se(this,null,function*(){let n=e,{speaker_ref:s,abortSignal:a}=n,l=Pe(n,["speaker_ref","abortSignal"]);if(a?.aborted)throw new ae;if(this.proxy!==r)throw new b("The model of this speech stream is not loaded anymore","inference_error");let o=this.seed!==void 0?{seed:this.seed}:{},i=yield new Y(r.wllamaAction("tts",{_name:"tts__req",data_json:JSON.stringify(k(k({},o),l)),files:s?[new Uint8Array(s)]:[]}));if(!i.success)throw new b(i.message||"Model failed to start speech generation","inference_error");let u=i.req_id,f=()=>c(this,null,function*(){this.proxy===r&&(yield this.cancelRequest(u))}),_=()=>{f()};a?.addEventListener("abort",_,{once:!0});let y=!1;try{for(;;){if(a?.aborted)throw new ae;let p=yield new Y(r.wllamaAction("get_result",{_name:"gres_req",req_id:u}));if(a?.aborted)throw new ae;if(y=!p.has_more,p.data_json){let d=this.jsonDecode(p.data_json);if(p.is_error)throw new b(d.message||"Unknown speech error","inference_error");yield{audio:p.data_raw.slice().buffer,sample_rate:d.sample_rate,final:d.final}}if(y)return}}finally{a?.removeEventListener("abort",_),y||(yield new Y(f()))}})}getSingleResult(e,r){return c(this,null,function*(){let n=!1;try{for(;;){let s=yield this.proxy.wllamaAction("get_result",{_name:"gres_req",req_id:e}),a=s.data_json;if(a&&a.length>0){if(s.is_error){let l=this.jsonDecode(a);throw new b(l.message||`Unknown ${r} error`,"inference_error")}return n=!0,this.jsonDecode(a)}if(!s.has_more){n=!0;break}}throw new b(`No ${r} result received`,"inference_error")}finally{n||(yield this.cancelRequest(e))}})}getResponse(e,r,n){return c(this,null,function*(){var s,a;let l=null,o=!1;try{for(;;){if((s=e.abortSignal)!=null&&s.aborted)throw new ae;let i=yield this.proxy.wllamaAction("get_result",{_name:"gres_req",req_id:n}),u=i.data_json;if(!u||u.length===0){if(i.has_more)continue;o=!0;break}if(u=="null")continue;let f=this.jsonDecode(u);if(l=f,i.is_error)throw this.logger().error("Model returned an error:",f),new b(f.message||"Unknown inference error","inference_error");if(r){Array.isArray(f)||(f=[f]);for(let _ of f)(a=e.onData)==null||a.call(e,_),l=_}if(!i.has_more){o=!0;break}}}finally{o||(yield this.cancelRequest(n))}return l})}checkWasmVersion(e){return c(this,null,function*(){let r=s=>s?.split("-").pop();if(r(e)===r(pe))return;let n=`wasm file version (${e??"unknown"}) does not match the expected version (${pe})`;if(this.config.skipVersionCheck){this.logger().warn(n);return}throw yield this.exit(),new b(`${n}. Use the wasm file from the same release, or set skipVersionCheck to ignore this error`,"version_mismatch")})}getWorkerResources(){let e={wasmPath:Ie(this.pathConfig.default),compat:!1};return(fe()?!ut():Zt())&&(this.compat?(this.compat.wasm===Ye.wasm&&(this.logger().warn("Compatibility mode is activated, using resources from CDN. To use local resources, please refer to @wllama/wllama-compat package."),this.logger().warn("IMPORTANT: Performance will be significantly degraded in compatibility mode.")),e.wasmPath=Ie(this.compat.wasm),e.jsPath=this.compat.worker,e.compat=!0):this.logger().warn("Not using compat mode, the browser does not support JSPI or wasm relaxed SIMD: WebGPU and models over 4GB are disabled")),fe()&&!ie()&&this.logger().warn('This version of Firefox does not support JSPI, WebGPU and models over 4GB are disabled. Consider updating it, or enabling "javascript.options.wasm_js_promise_integration" in "about:config".'),e}};h(xe,"RPC_NEEDS_ASYNC_READ","The model does not fit in one wasm instance (4GB): rpc workers need a browser with JSPI, or the compat build (see setCompat)");h(xe,"RPC_NEEDS_MULTI_THREAD","The model does not fit in one wasm instance (4GB): the single-thread build does not support more than that. Bigger models need multi-thread (see the Cross-Origin headers in README, and n_threads > 1)");var bt=xe;globalThis.WasBasWllama=bt;})();
