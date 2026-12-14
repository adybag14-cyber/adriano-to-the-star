/* An explicitly fictitious field and terrain plate. Both redraw on input
   only. No ephemerides, camera, headset or render loop are needed here. */
const TAU = Math.PI * 2;
const W = 1080, H = 900;

function seed(value) {
  let state = value;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function spot(ctx, x, y, size, colour) {
  ctx.beginPath();
  ctx.arc(x, y, size, 0, TAU);
  ctx.fillStyle = colour;
  ctx.fill();
}

function bloom(ctx, x, y, radius, colour, core = 0) {
  const glow = ctx.createRadialGradient(x, y, core, x, y, radius);
  glow.addColorStop(0, colour);
  glow.addColorStop(1, 'transparent');
  spot(ctx, x, y, radius, glow);
}

function path(ctx, points, colour, width = 1) {
  ctx.beginPath();
  points.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke();
}

function sky(ctx, angle, isTerrain) {
  const random = seed(112_158);
  const fog = ctx.createLinearGradient(0, 0, 0, H);
  const stops = isTerrain ? ['#020914','#172947','#79535a','#ffc17e','#111523']
    : ['#020613','#081120','#0b1221','#080d17','#02060e'];
  stops.forEach((colour, i) => fog.addColorStop(i / (stops.length - 1), colour));
  ctx.fillStyle = fog;
  ctx.fillRect(0, 0, W, H);
  for (let i=0; i<1650; i++) {
    const x = ((random() + 1 + angle/TAU) % 1) * W;
    const y = random() * (isTerrain ? 545 : H);
    const r = .5 + 1.6 * random() ** 8;
    ctx.globalAlpha = (.18 + random() * .78) * (isTerrain ? 1 - y/545 : 1);
    spot(ctx, x, y, r, i % 7 ? '#d5e8ff' : '#ffbd9b');
    if (r > 1.9) bloom(ctx, x, y, 9, '#b9dcff9c');
  }
  ctx.globalAlpha = 1;
}

function atlas(ctx, angle) {
  sky(ctx, angle, false);
  ctx.save();
  ctx.translate(540, 435);
  ctx.rotate(-.28);
  bloom(ctx, 0, 0, 500, '#28456960');
  // Thin engraved graticule and a rotating, inclined sky sphere.
  for (let i=0; i<120; i++) {
    const a = TAU*i/120;
    const c = Math.cos(a), s = Math.sin(a);
    const size = i%10===0 ? 18 : 7;
    path(ctx, [[c*384,s*384],[c*(384+size),s*(384+size)]],i%10 ? '#84a4bf72' : '#f0eddfb0',1.5);
  }
  for (let i=-5; i<=5; i++) {
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.max(1,366*Math.abs(Math.cos(i*Math.PI/11+angle))), 366, 0, 0, TAU);
    ctx.strokeStyle = '#9ab6db42';
    ctx.stroke();
    const latitude = Math.PI * i/12;
    ctx.beginPath();
    ctx.ellipse(0, 365*Math.sin(latitude)*.965, 366*Math.cos(latitude), 96*Math.cos(latitude), 0, 0, TAU);
    ctx.stroke();
  }
  const point = (lon, lat) => {
    const x = Math.sin(lon+angle) * Math.cos(lat);
    const z = Math.cos(lon+angle) * Math.cos(lat);
    return [366*x, 366*(Math.sin(lat)*.965 + .262*z), z];
  };
  const random = seed(358);
  for(let i=0;i<1050;i++) {
    const [x,y,z] = point(random()*TAU, Math.asin(random()*2-1));
    const radius = .6 + random() ** 6 * 4;
    spot(ctx,x,y,radius,z>0 ? '#b9d9ffcc' : '#6b88a26e');
    if (z>.2 && radius>3.6) bloom(ctx,x,y,16,'#5195e9b0');
  }
  const stars = [[-1,-.25],[-.61,.12],[-.33,-.36],[.12,-.44],[.1,.18],[.55,.14],[.79,.56]];
  const marks = stars.map(([lon,lat])=>point(lon,lat));
  path(ctx, marks, '#ffd0adbc',2.2);
  for (const [x,y] of marks) {
    bloom(ctx,x,y,53,'#fd8249ae');
    path(ctx, [[x-22,y],[x+22,y]], '#ffbf88',1.5);
    path(ctx, [[x,y-22],[x,y+22]], '#ffbf88',1.5);
    spot(ctx,x,y,5.5,'#fffcdf');
  }
  const [x,y] = marks[4];
  ctx.strokeStyle='#fee1bd';
  ctx.lineWidth=1.4;
  ctx.beginPath();
  ctx.arc(x,y,34,0,TAU);
  ctx.stroke();
  ctx.restore();
}

function landscape(ctx, angle) {
  sky(ctx, angle, true);
  const starX = 580 + Math.cos(angle-.5)*286;
  const starY = 465 - Math.sin(angle+.6)*68;
  bloom(ctx,starX,starY,370,'#ff886b');
  bloom(ctx,starX,starY,134,'#ffd59c');
  spot(ctx,starX,starY,44,'#fff5dc');
  const x = 303 + 172*Math.sin(angle), y = 235 + 68*Math.sin(angle+.1);
  const moon = ctx.createRadialGradient(x-79,y-46,32,x-52,y-33,231);
  moon.addColorStop(0,'#0e1a2a');
  moon.addColorStop(.52,'#15233a');
  moon.addColorStop(.73,'#504451');
  moon.addColorStop(.81,'#b17968');
  moon.addColorStop(.86,'#ffcfad');
  moon.addColorStop(1,'#fff4d7');
  spot(ctx,x,y,149,moon);
  const random = seed(236);
  const ground = ['#ac7171','#805970','#6b4962','#493950','#312b46','#242539','#131d32','#091425','#06101e'];
  // Each horizon is periodic in bearing; -180° and +180° meet.
  ground.forEach((fill, i) => {
    const ridge=[];
    const centre = 488 + i*48;
    const phase = random()*TAU;
    const f = 1 + i;
    for(let u=-1;u<=W+2;u+=2) {
      const a = u/280 + angle + phase;
      const h = 56*Math.sin(a*2) + 31*Math.cos(3*a+phase) + 23*Math.sin(5*a-.4*f)
        + 17*Math.sin(9*a) + 8*Math.cos(24*a) + 4*Math.sin(49*a+phase)
        + 2*Math.cos(101*a+f) + random()*2;
      ridge.push([u,centre - h]);
    }
    ctx.beginPath();
    ctx.moveTo(-1,H);
    ridge.forEach(([u,v])=>ctx.lineTo(u,v));
    ctx.lineTo(W+2,H);
    ctx.closePath();
    const rock=ctx.createLinearGradient(0,centre-45,0,centre+80);
    rock.addColorStop(0,fill);
    rock.addColorStop(1,i<3 ? '#dc917b' : ground[Math.min(8,i+1)]);
    ctx.fillStyle=rock;
    ctx.fill();
    path(ctx,ridge,i<4?'#ffcca455':'#d2afc126',1.4);
    for (let k=1;k<ridge.length;k+=2) {
      const [a,b]=ridge[k];
      const shade = ridge[k-1][1]-b;
      if (shade<0) {
        path(ctx,[[a,b],[a-5,b+9],[a-14,b+30+random()*38]],'#ffe3b410',.6+Math.abs(shade)*.42);
      }
    }
  });
}

export function mountStudy(canvas, control, isTerrain) {
  const context = canvas.getContext('2d',{alpha:false});
  if (!context) return false;
  const readout = control.parentElement.querySelector('output');
  const draw = () => {
    const degrees = Number(control.value);
    readout.value = degrees + '°';
    control.setAttribute('aria-valuetext', degrees + ' degrees');
    (isTerrain ? landscape : atlas)(context, degrees * TAU/360);
  };
  let frame;
  control.addEventListener('input', () => {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; draw(); });
  });
  draw();
  return true;
}
