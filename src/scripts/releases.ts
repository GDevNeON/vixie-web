import {devices,platforms,type Platform,type ReleaseLabels} from '../components/phase/content'

type State = 'unverified'|'closed'|'paused'|'available'
type News = {verified:true,platform:Platform,date:string,en:string,vi:string}
type Feed = {platforms:Record<Platform,State>,news:News[]}

export async function releases(){
  const root=document.documentElement
  const lang=root.lang==='vi'?'vi':'en'
  const current=()=>root.dataset.os as Platform
  const news=document.querySelector<HTMLElement>('[data-news]')
  const home=document.getElementById('availability')
  const raw=document.body.dataset.releaseCopy
  if((!news&&!home)||!raw)return
  const labels=JSON.parse(raw) as ReleaseLabels
  try{
    const response=await fetch('/release-news.json')
    if(!response.ok)throw Error()
    const feed=await response.json() as Feed
    if(!platforms.every(os=>['unverified','closed','paused','available'].includes(feed.platforms[os]))||!Array.isArray(feed.news))throw Error()
    const state=(os:Platform)=>labels[os][feed.platforms[os]]
    const entries=feed.news.filter(n=>n.verified===true && n[lang] && /^\d{4}-\d\d-\d\d$/.test(n.date)&&Number.isFinite(Date.parse(n.date)))
      .sort((a,b)=>b.date.localeCompare(a.date))
    function render(){
      const os=current()
      for(const key of platforms){
        const hint=document.querySelector<HTMLElement>('[data-status="'+key+'"]')
        if(hint)hint.textContent=state(key)
      }
      const partial=platforms.filter(k=>feed.platforms[k]==='available').length===1
      if(home)home.textContent=partial?platforms.map(k=>devices[k]+' · '+state(k)).join(' / '):
        feed.platforms[os]==='unverified'?labels[os].pending:devices[os]+' · '+state(os)
      const cost=document.querySelector('#cost-status p')
      if(cost)cost.textContent=feed.platforms[os]==='unverified'?labels.shortPending:state(os)
      if(news){
        news.textContent=entries.filter(n=>n.platform===os).map(n=>n.date+' · '+n[lang]).join('\n') || labels.news
      }
    }
    render()
    document.addEventListener('platformchange',render)
  }catch{
    // A failed request leaves availability unknown, not a confirmed closure.
    if(home){
      const unknown=()=>{ home.textContent=labels[current()].unverified }
      unknown()
      document.addEventListener('platformchange',unknown)
    }
    if(news)news.textContent=labels.newsError
  }
}
