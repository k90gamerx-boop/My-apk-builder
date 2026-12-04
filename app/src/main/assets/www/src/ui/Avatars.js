                            
             
                
             
               
               
                
                 
                                                                                       
 

export const AVATARS                       = [
  { id: 'av1', label: 'Ace', bg: 'linear-gradient(135deg,#0ea5e9,#1d4ed8)', hair: '#451a03', skin: '#fed7aa', shirt: '#2563eb', accent: '#38bdf8', style: 'spiky' },
  { id: 'av2', label: 'King', bg: 'linear-gradient(135deg,#f59e0b,#b45309)', hair: '#1e293b', skin: '#fdba74', shirt: '#7c2d12', accent: '#fde047', style: 'crown' },
  { id: 'av3', label: 'Nova', bg: 'linear-gradient(135deg,#ec4899,#9333ea)', hair: '#78350f', skin: '#ffedd5', shirt: '#db2777', accent: '#f472b6', style: 'bob' },
  { id: 'av4', label: 'Spark', bg: 'linear-gradient(135deg,#10b981,#047857)', hair: '#0f172a', skin: '#fed7aa', shirt: '#059669', accent: '#34d399', style: 'cap' },
  { id: 'av5', label: 'Vibe', bg: 'linear-gradient(135deg,#6366f1,#312e81)', hair: '#7c2d12', skin: '#fdba74', shirt: '#4338ca', accent: '#22d3ee', style: 'glasses' },
  { id: 'av6', label: 'Blaze', bg: 'linear-gradient(135deg,#f43f5e,#9f1239)', hair: '#1c1917', skin: '#fed7aa', shirt: '#be123c', accent: '#fbbf24', style: 'headband' },
  { id: 'av7', label: 'Luna', bg: 'linear-gradient(135deg,#8b5cf6,#4c1d95)', hair: '#312e81', skin: '#ffedd5', shirt: '#7c3aed', accent: '#c084fc', style: 'bun' },
  { id: 'av8', label: 'Bot', bg: 'linear-gradient(135deg,#334155,#0f172a)', hair: '#0ea5e9', skin: '#cbd5e1', shirt: '#1e293b', accent: '#22d3ee', style: 'hoodie' },
]         ;

export function createAvatarElement(avatarId        , sizePx = 44)              {
  const av = AVATARS.find((a) => a.id === avatarId) ?? AVATARS[0];
  const wrap = document.createElement('div');
  wrap.className = 'avatar-badge';
  wrap.style.width = `${sizePx}px`;
  wrap.style.height = `${sizePx}px`;
  wrap.style.background = av.bg;

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');

  const parts           = [];
  // Shoulders / hoodie
  parts.push(`<path d="M12 64 C14 48 50 48 52 64 Z" fill="${av.shirt}"/>`);
  // Neck & head
  parts.push(`<rect x="27" y="42" width="10" height="8" rx="4" fill="${av.skin}"/>`);
  parts.push(`<circle cx="32" cy="30" r="15" fill="${av.skin}"/>`);

  // Hair / style
  if (av.style === 'spiky') {
    parts.push(`<path d="M16 27 C16 14 48 14 48 27 L45 19 L39 22 L33 13 L26 21 L20 17 Z" fill="${av.hair}"/>`);
  } else if (av.style === 'bob') {
    parts.push(`<path d="M15 32 C14 14 50 14 49 32 L49 41 C45 38 45 27 42 23 C36 20 28 20 22 23 C19 27 19 38 15 41 Z" fill="${av.hair}"/>`);
  } else if (av.style === 'cap') {
    parts.push(`<path d="M16 24 C18 12 46 12 48 24 Z" fill="${av.accent}"/>`);
    parts.push(`<path d="M15 24 H53 C53 27 47 28 32 27 C22 27 15 26 15 24 Z" fill="${av.shirt}"/>`);
  } else if (av.style === 'crown') {
    parts.push(`<path d="M17 24 C17 15 47 15 47 24 Z" fill="${av.hair}"/>`);
    parts.push(`<path d="M19 19 L22 9 L28 15 L32 7 L36 15 L42 9 L45 19 Z" fill="#fde047" stroke="#b45309" stroke-width="1.5"/>`);
  } else if (av.style === 'headband') {
    parts.push(`<path d="M17 24 C17 14 47 14 47 24 Z" fill="${av.hair}"/>`);
    parts.push(`<rect x="17" y="21" width="30" height="4.5" rx="2" fill="${av.accent}"/>`);
  } else if (av.style === 'bun') {
    parts.push(`<circle cx="32" cy="11" r="7" fill="${av.hair}"/>`);
    parts.push(`<path d="M17 26 C17 15 47 15 47 26 Z" fill="${av.hair}"/>`);
  } else if (av.style === 'hoodie') {
    // AI Bot visor
    parts.push(`<rect x="20" y="23" width="24" height="9" rx="4.5" fill="#0f172a"/>`);
    parts.push(`<circle cx="26.5" cy="27.5" r="2.5" fill="${av.accent}"/>`);
    parts.push(`<circle cx="37.5" cy="27.5" r="2.5" fill="${av.accent}"/>`);
  } else {
    parts.push(`<path d="M17 25 C17 14 47 14 47 25 Z" fill="${av.hair}"/>`);
  }

  // Eyes & smile (for non-bot)
  if (av.style !== 'hoodie') {
    parts.push(`<circle cx="26.5" cy="30" r="2.1" fill="#0f172a"/>`);
    parts.push(`<circle cx="37.5" cy="30" r="2.1" fill="#0f172a"/>`);
    parts.push(`<circle cx="27.2" cy="29.3" r="0.7" fill="#ffffff"/>`);
    parts.push(`<circle cx="38.2" cy="29.3" r="0.7" fill="#ffffff"/>`);
    if (av.style === 'glasses') {
      parts.push(`<rect x="21.5" y="26.5" width="9" height="7" rx="2.5" fill="none" stroke="${av.accent}" stroke-width="1.8"/>`);
      parts.push(`<rect x="33.5" y="26.5" width="9" height="7" rx="2.5" fill="none" stroke="${av.accent}" stroke-width="1.8"/>`);
      parts.push(`<line x1="30.5" y1="29.5" x2="33.5" y2="29.5" stroke="${av.accent}" stroke-width="1.8"/>`);
    }
    parts.push(`<path d="M27 37 Q32 41 37 37" fill="none" stroke="#9a3412" stroke-width="2" stroke-linecap="round"/>`);
  } else {
    parts.push(`<path d="M27 37 H37" stroke="#0f172a" stroke-width="2" stroke-linecap="round"/>`);
  }

  svg.innerHTML = parts.join('');
  wrap.appendChild(svg);
  return wrap;
}

export function createCarromLogoMarkup(compact = false)         {
  const scale = compact ? 'logo-crest compact' : 'logo-crest';
  return `
    <div class="${scale}">
      <div class="logo-crown" aria-hidden="true">👑</div>
      <div class="logo-wreath-row">
        <span class="laurel left" aria-hidden="true">🌿</span>
        <div class="logo-wordmark">
          <span class="logo-carrom">Carrom</span>
          <span class="logo-3d-pill">3D</span>
        </div>
        <span class="laurel right" aria-hidden="true">🌿</span>
      </div>
    </div>
  `;
}
