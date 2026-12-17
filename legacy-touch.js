/* A quick tap on a button on iOS 9 must not wait for double-tap detection.
   Preserve native file inputs, links, scrolling, pinch zoom and keyboard activation. */
(function(w){
 'use strict';
 function install(doc){
  var tap=null,recent=[],dispatching=false;
  function button(node){while(node&&node!==doc){if(String(node.tagName).toUpperCase()==='BUTTON')return node.disabled?null:node;node=node.parentNode;}return null;}
  function clear(){if(tap)tap.node.removeAttribute('data-pressed');tap=null;}
  doc.addEventListener('touchstart',function(e){
   clear();if(e.touches.length!==1)return;
   var node=button(e.target);if(!node)return;
   var t=e.touches[0];tap={node:node,x:t.clientX,y:t.clientY,id:t.identifier};node.setAttribute('data-pressed','1');
  },false);
  doc.addEventListener('touchmove',function(e){
   if(!tap)return;var t=e.touches[0];if(e.touches.length!==1||!t||t.identifier!==tap.id||Math.abs(t.clientX-tap.x)>12||Math.abs(t.clientY-tap.y)>12)clear();
  },false);
  doc.addEventListener('touchcancel',clear,false);
  doc.addEventListener('touchend',function(e){
   if(!tap)return;var node=tap.node,t=e.changedTouches[0],valid=t&&t.identifier===tap.id&&e.touches.length===0&&Math.abs(t.clientX-tap.x)<=12&&Math.abs(t.clientY-tap.y)<=12&&button(e.target)===node;
   clear();if(!valid||node.disabled||e.cancelable===false)return;
   e.preventDefault();var now=Date.now();recent=recent.filter(function(item){return item.node!==node&&now-item.at<700;});recent.push({node:node,at:now});dispatching=true;
   try{node.click();}finally{dispatching=false;}
  },false);
  // Old WebKit may still synthesize a delayed mouse click. Never count a tap twice.
  doc.addEventListener('click',function(e){
   if(dispatching||!(e.detail>0))return;var node=button(e.target),now=Date.now();recent=recent.filter(function(item){return now-item.at<700;});
   if(recent.some(function(item){return item.node===node;})){e.preventDefault();e.stopImmediatePropagation();}
  },true);
 }
 w.tatameFastTouch={install:install};
}(window));
