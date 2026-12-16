import {copy,devices,platforms,type Platform} from '../components/phase/content'

type State = 'unverified'|'closed'|'paused'|'available'
type News = {verified:true,platform:Platform,date:string,en:string,vi:string}
type Feed = {platforms:Record<Platform,State>,news:News[]}

export async function releases(){
  const root=document.documentElement
  const lang=root.lang==='vi'?'vi':'en'
  const {t}=copy(lang)
  const current=()=>root.dataset.os as Platform
  const news=document.querySelector<HTMLElement>('[data-news]')
  const home=document.getElementById('availability')
  if(!news&&!home)return
  try{
    const response=await fetch('/release-news.json')
    if(!response.ok)throw Error()
    const feed=await response.json() as Feed
    if(!platforms.every(os=>['unverified','closed','paused','available'].includes(feed.platforms[os]))||!Array.isArray(feed.news))throw Error()
    const state=(os:Platform)=>t(feed.platforms[os],os)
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
        feed.platforms[os]==='unverified'?t('pending',os):devices[os]+' · '+state(os)
      const cost=document.querySelector('#cost-status p')
      if(cost)cost.textContent=feed.platforms[os]==='unverified'?t('shortPending'):state(os)
      if(news){
        news.textContent=entries.filter(n=>n.platform===os).map(n=>n.date+' · '+n[lang]).join('\n') || t('news')
      }
    }
    render()
    document.addEventListener('platformchange',render)
  }catch{
    if(news)news.textContent=t('newsError')
  }
}
