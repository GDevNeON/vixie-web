import { motion as reduced } from './reveals'

// The two registered frames are the only playback source. No model or audio.
export function playback(settle:(img:HTMLImageElement)=>void) {
  const panel=document.querySelector<HTMLElement>('.playback')
  const after=document.querySelector<HTMLImageElement>('.contact_after img.wallpaper')
  const before=document.querySelector<HTMLImageElement>('.contact_before img.wallpaper')
  if (!panel || !before || !after) return () => {}
  const messages=JSON.parse(panel.dataset.labels!) as Record<string,string>
  const button=panel.querySelector<HTMLButtonElement>('[data-play]')!
  const reset=panel.querySelector<HTMLButtonElement>('[data-reset]')!
  const status=panel.querySelector<HTMLElement>('[data-message]')!
  const output=panel.querySelector('output')!
  const progress=panel.querySelector('progress')!
  const size=panel.querySelector<HTMLElement>('[data-size]')!
  let controller:AbortController|undefined, url='', anim:Animation|undefined
  let frame:HTMLImageElement|undefined, state='load'
  const update=(action:string,message='')=>{
    state=action
    button.textContent=messages[action]
    status.textContent=messages[message]||''
    reset.hidden=!frame
    if(action!=='cancel'){progress.hidden=true;output.value=''}
  }
  const clear=()=>{
    controller?.abort()
    controller=undefined
    anim?.cancel()
    anim=undefined
    frame?.remove()
    frame=undefined
    if(url) URL.revokeObjectURL(url)
    url=''
    const bytes=Number(after.getAttribute('data-size-'+document.documentElement.dataset.os))
    size.textContent=new Intl.NumberFormat(document.documentElement.lang,{maximumFractionDigits:2}).format(bytes/1e6)+' MB'
    panel.hidden=false
    update('load')
  }
  const load=async()=>{
    const request=new AbortController()
    controller=request
    update('cancel','loading')
    let decode=false
    try {
      const response=await fetch(after.getAttribute('data-full-'+document.documentElement.dataset.os)!,{signal:request.signal})
      if(!response.ok)throw Error()
      const total=Number(response.headers.get('content-length'))
      const reader=response.body?.getReader()
      const chunks:BlobPart[]=[]
      let received=0
      if(reader) {
        while(true){
          const {done,value}=await reader.read()
          if(request.signal.aborted)return
          if(done) break
          chunks.push(new Uint8Array(value))
          received+=value.length
          if(total>0 && total>=received && !response.headers.get('content-encoding')){
            progress.hidden=false
            progress.max=total
            progress.value=received
            progress.style.setProperty('--received',String(received/total))
            output.value=Math.floor(100*received/total)+'%'
          }
        }
      } else chunks.push(await response.blob())
      if(request.signal.aborted)return
      decode=true
      update('cancel','preparing')
      const hd=new Image()
      url=URL.createObjectURL(new Blob(chunks,{type:'image/webp'}))
      hd.src=url
      await hd.decode()
      if(request.signal.aborted)return
      if(!hd.animate&&!reduced.matches)throw Error()
      frame=hd
      frame.className='wallpaper reaction'
      frame.alt=''
      frame.hidden=true
      before.after(frame)
      update('play','ready')
    }catch{
      if(!request.signal.aborted){clear();update('retry',decode?'unsupported':'failed')}
    }
  }
  button.onclick=()=>{
    if(state==='cancel'){clear();return}
    if (state === 'stop') { stopResponse(); return }
    if(state==='play'&&frame){
      if (document.hidden) return
      settle(before)
      frame.hidden=false
      if (reduced.matches || typeof frame.animate !== 'function') { update('stop'); return }
      anim=frame.animate([{opacity:0},{opacity:1}],{duration:300,easing:'ease-out'})
      update('stop')
      anim.onfinish = event => {
        if (event.target === anim && state === 'stop' && url) stopResponse()
      }
      return
    }
    void load()
  }
  reset.onclick=()=>{clear();button.focus()}
  function stopResponse() {
    if (!frame || state !== 'stop') return
    if (anim) {
      anim.onfinish = null
      anim.cancel()
      anim = undefined
    }
    frame.hidden = true
    update('play', 'ready')
  }
  reduced.addEventListener('change', () => {
    // A new restriction settles an active effect, but keeps the requested
    // asset and the same control. Increasing motion never restarts it.
    if (reduced.matches && anim) stopResponse()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopResponse()
  })
  window.addEventListener('pagehide',clear)
  clear()
  return clear
}
