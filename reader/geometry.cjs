'use strict';

function validBounds(value) {
  return value && ['x','y','width','height'].every(key=>Number.isFinite(value[key]) && Math.abs(value[key]) < 1000000)
    && value.width >= 200 && value.height >= 150;
}

function fitBounds(saved, areas, fallback) {
  const valid = validBounds(saved);
  let area = valid && areas.find(a=>saved.x < a.x+a.width && saved.x+saved.width > a.x && saved.y < a.y+a.height && saved.y+saved.height > a.y);
  area = area || fallback;
  const width = Math.min(Math.max(480, valid ? Math.round(saved.width) : 1000), area.width-24);
  const height = Math.min(Math.max(360, valid ? Math.round(saved.height) : 850), area.height-24);
  const x = valid && saved.x < area.x+area.width && saved.x+saved.width > area.x ? saved.x : area.x+(area.width-width)/2;
  const y = valid && saved.y < area.y+area.height && saved.y+saved.height > area.y ? saved.y : area.y+(area.height-height)/2;
  return {x:Math.round(Math.max(area.x,Math.min(x,area.x+area.width-width))),
    y:Math.round(Math.max(area.y,Math.min(y,area.y+area.height-height))),width,height};
}

function centeredBounds(saved, area, maximum={width:1280,height:1024}) {
  const size={x:area.x,y:area.y,width:Math.min(validBounds(saved)?saved.width:maximum.width,maximum.width,Math.floor(area.width*.7)),height:Math.min(validBounds(saved)?saved.height:maximum.height,maximum.height,Math.floor(area.height*.8))};
  const fitted=fitBounds(size,[area],area);
  return {...fitted,x:Math.round(area.x+(area.width-fitted.width)/2),y:Math.round(area.y+(area.height-fitted.height)/2)};
}

function readerDimensions(argv){
  const dimension=(key,min,max,fallback)=>{
    const arg=argv.find(value=>value.startsWith('--reader-'+key+'='));
    const value=arg&&Number(arg.split('=')[1]);return Number.isInteger(value)&&value>=min&&value<=max?value:fallback;
  };
  return {width:dimension('width',480,4096,1280),height:dimension('height',360,2160,1024)};
}

module.exports = {validBounds,fitBounds,centeredBounds,readerDimensions};
