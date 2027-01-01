const test=require('node:test');
const assert=require('node:assert/strict');
const {validBounds,fitBounds,centeredBounds}=require('../reader/geometry.cjs');
const primary={x:0,y:30,width:1920,height:1050};
test('restore an existing window without moving it',()=>{
  const saved={x:130,y:110,width:860,height:640};
  assert.deepEqual(fitBounds(saved,[primary],primary),saved);
});
test('recover from a disconnected monitor',()=>{
  const result=fitBounds({x:4000,y:100,width:1000,height:800},[primary],primary);
  assert.ok(result.x>=primary.x && result.x+result.width<=primary.width);
  assert.ok(result.y>=primary.y);
});
test('respect displays with negative global coordinates',()=>{
  const left={x:-1920,y:0,width:1920,height:1080};
  const saved={x:-1500,y:100,width:800,height:600};
  assert.deepEqual(fitBounds(saved,[left,primary],primary),saved);
});
test('ignore corrupt settings and fit oversized windows',()=>{
  assert.equal(validBounds({x:NaN,y:0,width:800,height:600}),false);
  const result=fitBounds({x:0,y:0,width:5000,height:4000},[primary],primary);
  assert.ok(result.width<primary.width && result.height<primary.height);
  assert.equal(fitBounds(null,[primary],primary).width,1000);
});

test('reader opens centered and ignores saved position while retaining size',()=>{
  const saved={x:7,y:300,width:800,height:600};
  assert.deepEqual(centeredBounds(saved,primary),{x:560,y:255,width:800,height:600});
  const small={x:-1280,y:0,width:1280,height:720};
  const fitted=centeredBounds({x:4000,y:100,width:1600,height:1000},small);
  assert.equal(fitted.x,small.x+(small.width-fitted.width)/2);
  assert.equal(fitted.y,small.y+(small.height-fitted.height)/2);
});

test('oversized saved reader geometry cannot fill the display',()=>{
 const area={x:0,y:30,width:3840,height:1600};const fitted=centeredBounds({x:-1272,y:-547,width:3832,height:1627},area);
 assert.equal(fitted.width,1280);assert.equal(fitted.height,1024);
 assert.equal(fitted.x,1280);assert.equal(fitted.y,318);
});
test('independent reader width and height options fit the screen',()=>{
 const {readerDimensions}=require('../reader/geometry.cjs');
 assert.deepEqual(readerDimensions(['--reader-width=1600','--reader-height=700']),{width:1600,height:700});
 assert.deepEqual(readerDimensions(['--reader-width=bad','--reader-height=500']),{width:1280,height:500});
 const large={x:0,y:0,width:3840,height:1600},desired={width:1600,height:700};
 assert.equal(centeredBounds({x:0,y:0,...desired},large,desired).width,1600);
 assert.equal(centeredBounds({x:0,y:0,...desired},large,desired).height,700);
 const short={x:0,y:0,width:1920,height:720},fit=centeredBounds({x:0,y:0,width:1100,height:1024},short,{width:1100,height:1024});
 assert.equal(fit.width,1100);assert.ok(fit.height<720);
});
