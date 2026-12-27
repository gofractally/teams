window.calls=[];window.ipc=[];window.mode='grant'
export const onlyInHome=()=>false, quietField=()=>{}, account={ready:Promise.resolve()}
export const dock={visible:()=>true,onVisibility(){},ready:Promise.resolve({supervisor:true,account:'tester'}),open(...args){ipc.push(args)},peer:{onMessage(){},present:async()=>{}},every(){}}
export const clientPlugin=()=>({on(){},onSession(cb){window.relogin=cb},async call(k,v){
 if(k==='session')return {account:'tester'}
 if(k==='teams')return [{id:'1',name:'Sandbox'}]
 if(k==='team')return {id:'1',name:'Sandbox',people:[{name:'Tester',account:'tester'}],channels:[{id:'x',name:'general',about:''}],direct:[]}
 if(k==='names')return false
 if(k==='lines'||k==='unread')return []
 calls.push([k,v])
 if(k==='github_status'){
  if(mode==='absent')throw Error('not installed')
  return JSON.stringify(['ready','revoked'].includes(mode)?{ready:true,grant:'b'.repeat(32)}:{ready:false,state:'missing'})
 }
 if(k==='github_ask')return 'a'.repeat(32)
 if(k==='github_poll')return JSON.stringify(mode==='decline'?{ready:false,state:'declined'}:{ready:true,grant:'b'.repeat(32)})
 if(k==='github_read'){
  if(mode==='revoked')throw Error('revoked')
  if(v.grant!=='b'.repeat(32)||v.repo!=='acme/repo')throw Error('bad args')
  const rows=v.sha?Array.from({length:6},(_,i)=>({sha:String(i).repeat(40),commit:{message:(i===0?'<img src=x> summary':'Summary '+i)+'\nnot shown'}})):[{name:'dev',commit:{sha:'2'.repeat(40)}},{name:'main',commit:{sha:'1'.repeat(40)}}]
  return JSON.stringify({status:200,body:JSON.stringify(rows)})
 }
 throw Error('Unexpected '+k)
}})
