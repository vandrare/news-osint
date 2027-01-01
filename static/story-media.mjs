// Feed-supplied images only; a missing or failed image leaves the text layout intact.
export function storyThumbnail(item){
  if(!item.thumbnail)return null;
  let url;try{url=new URL(item.thumbnail);if(!['https:','http:'].includes(url.protocol)||url.username||url.password)return null;}catch{return null;}
  const image=document.createElement('img');image.className='news-thumbnail';image.src=url.href;image.alt='';image.loading='lazy';image.decoding='async';image.referrerPolicy='no-referrer';image.width=120;image.height=90;
  image.addEventListener('error',()=>image.remove(),{once:true});return image;
}
