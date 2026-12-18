// Sample a reflected environment across the rolled shoulder of each plate.
// The flat face remains CSS so gradients and text stay live while editing.
(()=>{
  const targets=[
    ['#profilePanel',12],['#postComposer',11],['#avatarWrap',8],
    ['#eventMedalsBox',7],['#profilePanel .stat',9],
    ['.tabs',7],['.tabs .tab',4],['#lorebookPanel .panel-intro',9],
    ['#postComposer .rich-toolbar',5],['#postEditor',5],['#publishPost',8]
  ];
  const plates=new Map(),painted=new WeakMap();
  const clamp=x=>Math.min(1,Math.max(0,x));
  const bell=(x,w)=>Math.exp(-((x/w)**2));
  const rgb=hex=>hex.slice(1).match(/../g).map(v=>parseInt(v,16));
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  let enabled=false,frame=0,tint,delay;
  function draw(el,depth){
    const w=el.offsetWidth,h=el.offsetHeight;
    if(!w||!h)return;
    const css=getComputedStyle(el);
    const radii=['TopLeft','TopRight','BottomLeft','BottomRight'].map(c=>
      Math.min(w/2,h/2,parseFloat(css['border'+c+'Radius'])||0));
    if(el.id==='avatarWrap')radii.fill(innerWidth<=700?19:25);
    const scale=Math.min(2,Math.max(1.5,devicePixelRatio));
    const key=[w,h,scale,...radii,...tint].join('/');
    if(painted.get(el)===key)return;
    painted.set(el,key);
    const W=canvas.width=Math.round(w*scale),H=canvas.height=Math.round(h*scale);
    const image=ctx.createImageData(W,H),pixels=image.data;
    const margin=Math.ceil((Math.max(depth,...radii)+1)*scale);
    for(let j=0;j<H;j++){
      const y=(j+.5)/scale,dy=Math.min(y,h-y);
      for(let i=0;i<W;i++){
        if(dy>depth+1&&i===margin&&W>2*margin)i=W-margin;
        const x=(i+.5)/scale,dx=Math.min(x,w-x);
        const r=radii[(y>h/2?2:0)+(x>w/2?1:0)];
        const a=Math.max(0,r-dx),b=Math.max(0,r-dy);
        const len=Math.sqrt(a*a+b*b);
        const d=len?r-len:Math.min(dx,dy);
        if(d<0||d>depth)continue;
        const nx=(x<w/2?-1:1)*(len?a/len:dx<dy?1:0);
        const ny=(y<h/2?-1:1)*(len?b/len:dx<dy?0:1);
        const t=d/depth,curve=2*Math.abs(nx*ny);
        const u=x/w,v=y/h;
        // Curved corners sweep across alternating dark and bright studio panels.
        const angle=Math.atan2(ny,nx);
        const bend=curve*(.13*Math.sin(5*angle)+.08*Math.sin(11*angle));
        const z=t+bend*(1-t);
        const sweep=.53+.31*Math.cos(u*6.4+v*2.7+.9)+.14*Math.sin(u*11-v*6)
          +.72*bell(u-.86,.17)*(1-v)+.55*bell(u-.69,.15)*v;
        const top=clamp(.53-.46*ny+.18*nx);
        const facet=curve*(.27*Math.sin(11*angle+z*4)+.21*Math.cos(18*angle-z*3));
        const light=.28+.13*top+.19*sweep+facet+.12*curve
          +.18*bell(z-.64,.12)*v+.12*Math.abs(nx)*bell(z-.51,.21)
          +(.22+.16*top)*bell(z-.12,.098)
          -.14*bell(z-.27,.1)
          +(.17+.16*top)*bell(z-.47,.23)
          +(.18+.41*top)*bell(z-.62,.108)
          -.24*bell(z-.84,.13)+.11*bell(z-.96,.055);
        const k=(j*W+i)*4;
        // Only the strongest reflections approach white.
        const bright=light>.55;
        const peak=clamp((light-1.09)*3.2);
        for(let c=0;c<3;c++)pixels[k+c]=bright?tint[c]+(255-tint[c])*peak:0;
        pixels[k+3]=255*clamp(bright?(light-.55)*1.26:(.55-light)*1.1)
          *clamp((1-t)*12)*clamp(d*scale);
      }
    }
    ctx.putImageData(image,0,0);
    el.style.setProperty('--relief','url('+canvas.toDataURL()+')');
  }
  function schedule(){
    if(frame||!enabled)return;
    frame=requestAnimationFrame(()=>{
      frame=0;
      if(enabled)plates.forEach((depth,el)=>draw(el,depth));
    });
  }
  const resize=new ResizeObserver(schedule);
  window.profileChrome=(on,colors,buttons)=>{
    if(on!==enabled){
      enabled=on;
      resize.disconnect();
      if(!on){
        plates.forEach((_,el)=>{el.style.removeProperty('--relief');painted.delete(el)});
        plates.clear();
        return;
      }
      for(const [selector,depth] of targets)document.querySelectorAll(selector).forEach(el=>{
        plates.set(el,depth);resize.observe(el)
      });
    }
    if(!enabled)return;
    const pigment=colors.length?colors:['#122d23'];
    const mid=rgb(pigment[Math.floor(pigment.length/2)]);
    const floor=Math.min(...mid),span=Math.max(...mid)-floor;
    const next=mid.map(c=>Math.round(144+110*(c-floor)/Math.max(span,32)));
    const style=document.body.style;
    style.setProperty('--chrome-tint',next.join(' '));
    style.setProperty('--chrome-base',pigment[0]);
    style.setProperty('--chrome-button',buttons[0]||pigment[0]);
    const ink=([r,g,b])=>.299*r+.587*g+.114*b>145?'#160e16':'#fff';
    style.setProperty('--button-ink',ink(rgb(buttons[0]||pigment[0])));
    style.setProperty('--tab-ink',ink(rgb(pigment[0])));
    clearTimeout(delay);
    if(!tint){tint=next;schedule()}
    else if(next.join()!==tint.join()){
      // Avoid encoding new surfaces at pointer frequency on the color wheel.
      delay=setTimeout(()=>{tint=next;schedule()},110);
    }
  };
})();
