import {useEffect} from 'react';
// 名单往下拉时表头保持可见。表格放得下：表头跟随页面，固定在顶栏下方（page）；
// 表格比容器宽、需要左右滑动：名单在自己的框内滚动，表头固定在框顶（box）；本来就限高的框直接固定在框顶（own）。
export function useStickyHeads(){
 useEffect(()=>{
  let frame=0;const root=document.documentElement;
  const mark=()=>{frame=0;
   const bar=document.querySelector<HTMLElement>('.topbar'),fixed=!!bar&&['sticky','fixed'].includes(getComputedStyle(bar).position);root.style.setProperty('--head-top',(fixed?bar!.offsetHeight:0)+'px');
   document.querySelectorAll<HTMLElement>('.table-scroll').forEach(box=>{
    const table=box.querySelector<HTMLElement>(':scope>table');if(!table?.querySelector(':scope>thead')||!box.offsetWidth)return;
    const was=box.dataset.head,limited=was==='own'||(!was&&getComputedStyle(box).maxHeight!=='none'),next=limited?'own':box.closest('.overlay')?'':table.offsetWidth<=box.offsetWidth+1?'page':window.innerWidth>760?'box':'';
    if((was||'')!==next){if(next)box.dataset.head=next;else delete box.dataset.head;}
   });
  };
  const later=()=>{if(!frame)frame=requestAnimationFrame(mark);};
  const seen=new MutationObserver(later),size=new ResizeObserver(later);seen.observe(document.body,{childList:true,subtree:true});size.observe(document.body);window.addEventListener('resize',later);later();
  return()=>{seen.disconnect();size.disconnect();window.removeEventListener('resize',later);cancelAnimationFrame(frame);};
 },[]);
}
