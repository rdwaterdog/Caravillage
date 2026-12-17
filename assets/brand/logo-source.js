// Each concept returns inner SVG markup (1024 coordinate space), no background.
const T='#0F766E', TD='#0B4F4A', O='#F97316', W='#FFFFFF';
const A = (fg=W, acc=O, dark=TD, cut=T) => `
  <g stroke-linejoin="round" stroke-linecap="round">
    <path d="M300 540 L300 430 L370 350 L440 430 L510 350 L580 430 L650 350 L720 430 L720 540 Z" fill="${fg}" stroke="${fg}" stroke-width="36"/>
    <rect x="196" y="520" width="632" height="170" rx="70" fill="${fg}"/>
    <path d="M345 485 v-40 l25 -26 l25 26 v40 Z M485 485 v-40 l25 -26 l25 26 v40 Z M625 485 v-40 l25 -26 l25 26 v40 Z" fill="${cut}" stroke="${cut}" stroke-width="14"/>
    <circle cx="350" cy="700" r="78" fill="${dark}" stroke="${cut}" stroke-width="22"/>
    <circle cx="674" cy="700" r="78" fill="${dark}" stroke="${cut}" stroke-width="22"/>
    <circle cx="350" cy="700" r="28" fill="${acc}"/>
    <circle cx="674" cy="700" r="28" fill="${acc}"/>
    <rect x="770" y="575" width="40" height="30" rx="12" fill="${acc}"/>
  </g>`;
const B = (fg=W, acc=O, dark=TD, cut=T) => {
  const r=265, cx=512, cy=512, a0=45*Math.PI/180, a1=315*Math.PI/180;
  const p=(a)=>[cx+r*Math.cos(a), cy-r*Math.sin(a)];
  const [x0,y0]=p(a0), [x1,y1]=p(a1);
  const dots=[120,180,240].map(d=>{const [x,y]=p(d*Math.PI/180);return `<circle cx="${x}" cy="${y}" r="30" fill="${cut}"/>`}).join('');
  return `<path d="M${x0} ${y0} A${r} ${r} 0 1 0 ${x1} ${y1}" fill="none" stroke="${fg}" stroke-width="130" stroke-linecap="round"/>
  ${dots}
  <g stroke-linejoin="round"><path d="M512 400 L612 488 L612 600 L412 600 L412 488 Z" fill="${acc}" stroke="${acc}" stroke-width="40"/>
  <rect x="487" y="530" width="50" height="70" rx="10" fill="${cut}"/></g>
  <circle cx="${x0}" cy="${y0}" r="30" fill="${acc}"/>`;
};
const C = (fg=W, acc=O, dark=TD, cut=T) => `
  <g stroke-linejoin="round">
    <path d="M512 170 L752 380 C762 390 766 405 766 430 C766 610 610 750 512 868 C414 750 258 610 258 430 C258 405 262 390 272 380 Z" fill="${fg}" stroke="${fg}" stroke-width="40"/>
    <path d="M440 455 L466 392 Q470 382 482 382 L542 382 Q554 382 558 392 L584 455 Z" fill="${cut}" stroke="${cut}" stroke-width="20"/>
    <path d="M458 448 L476 404 L548 404 L566 448 Z" fill="${fg}" opacity="0.9"/>
    <rect x="402" y="450" width="220" height="110" rx="40" fill="${cut}"/>
    <circle cx="448" cy="503" r="21" fill="${acc}"/>
    <circle cx="576" cy="503" r="21" fill="${acc}"/>
    <rect x="490" y="520" width="44" height="14" rx="7" fill="${fg}" opacity="0.85"/>
    <rect x="418" y="548" width="52" height="50" rx="14" fill="${cut}"/>
    <rect x="554" y="548" width="52" height="50" rx="14" fill="${cut}"/>
  </g>`;
module.exports={A,B,C,T,TD,O,W};
