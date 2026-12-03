/**
 * Lightweight self-contained React-compatible ESM runtime used when running
 * TSX/JSX previews or offline APK bundles without external node_modules/CDN access.
 */
export const REACT_SHIM_SOURCE = `
export const Fragment = Symbol.for('react.fragment');
export const StrictMode = Symbol.for('react.strict_mode');

let currentHookState = null;
let currentHookIndex = 0;
let activeRoot = null;
let pendingRender = false;
let pendingEffects = [];

function scheduleRender() {
  if (!activeRoot || pendingRender) return;
  pendingRender = true;
  queueMicrotask(() => {
    pendingRender = false;
    activeRoot.renderNow();
  });
}

export function createElement(type, props, ...children) {
  const flatChildren = [];
  const pushChild = (c) => {
    if (c === null || c === undefined || typeof c === 'boolean') return;
    if (Array.isArray(c)) {
      for (const item of c) pushChild(item);
    } else {
      flatChildren.push(c);
    }
  };
  for (const ch of children) pushChild(ch);

  const normalizedProps = props ? { ...props } : {};
  if (flatChildren.length === 1) normalizedProps.children = flatChildren[0];
  else if (flatChildren.length > 1) normalizedProps.children = flatChildren;

  return { $$typeof: Symbol.for('react.element'), type, props: normalizedProps, key: normalizedProps.key ?? null };
}

export const jsx = (type, props, key) => ({
  $$typeof: Symbol.for('react.element'),
  type,
  props: props || {},
  key: key ?? props?.key ?? null,
});
export const jsxs = jsx;

const componentStore = new Map();

export function useState(initial) {
  const store = currentHookState;
  const idx = currentHookIndex++;
  if (!(idx in store.hooks)) {
    store.hooks[idx] = typeof initial === 'function' ? initial() : initial;
  }
  const setState = (next) => {
    const prev = store.hooks[idx];
    const resolved = typeof next === 'function' ? next(prev) : next;
    if (!Object.is(prev, resolved)) {
      store.hooks[idx] = resolved;
      scheduleRender();
    }
  };
  return [store.hooks[idx], setState];
}

export function useReducer(reducer, initialArg, init) {
  const [state, setState] = useState(() => (init ? init(initialArg) : initialArg));
  const dispatch = (action) => setState((prev) => reducer(prev, action));
  return [state, dispatch];
}

export function useRef(initialValue) {
  const store = currentHookState;
  const idx = currentHookIndex++;
  if (!(idx in store.hooks)) {
    store.hooks[idx] = { current: initialValue };
  }
  return store.hooks[idx];
}

function depsChanged(prevDeps, nextDeps) {
  if (!prevDeps || !nextDeps) return true;
  if (prevDeps.length !== nextDeps.length) return true;
  for (let i = 0; i < nextDeps.length; i++) {
    if (!Object.is(prevDeps[i], nextDeps[i])) return true;
  }
  return false;
}

export function useMemo(factory, deps) {
  const store = currentHookState;
  const idx = currentHookIndex++;
  const entry = store.hooks[idx];
  if (!entry || depsChanged(entry.deps, deps)) {
    const value = factory();
    store.hooks[idx] = { value, deps };
    return value;
  }
  return entry.value;
}

export function useCallback(fn, deps) {
  return useMemo(() => fn, deps);
}

export function useEffect(effect, deps) {
  const store = currentHookState;
  const idx = currentHookIndex++;
  const prev = store.hooks[idx];
  if (!prev || depsChanged(prev.deps, deps)) {
    const entry = { deps, cleanup: prev?.cleanup || null };
    store.hooks[idx] = entry;
    pendingEffects.push(() => {
      if (typeof entry.cleanup === 'function') {
        try { entry.cleanup(); } catch {}
      }
      const cleanup = effect();
      entry.cleanup = typeof cleanup === 'function' ? cleanup : null;
    });
  }
}

export function createContext(defaultValue) {
  const ctx = { _currentValue: defaultValue };
  ctx.Provider = ({ value, children }) => {
    const prev = ctx._currentValue;
    ctx._currentValue = value;
    try {
      return createElement(Fragment, null, children);
    } finally {
      queueMicrotask(() => { ctx._currentValue = prev; });
    }
  };
  return ctx;
}

export function useContext(ctx) {
  return ctx._currentValue;
}

const SVG_TAGS = new Set([
  'svg', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse', 'g', 'defs', 'linearGradient', 'stop', 'text',
]);

function applyStyle(el, styleObj) {
  if (!styleObj) return;
  if (typeof styleObj === 'string') {
    el.setAttribute('style', styleObj);
    return;
  }
  const unitless = new Set(['opacity', 'zIndex', 'fontWeight', 'lineHeight', 'flex', 'flexGrow', 'flexShrink', 'order', 'scale']);
  for (const [k, v] of Object.entries(styleObj)) {
    if (v === null || v === undefined) continue;
    const val = typeof v === 'number' && !unitless.has(k) ? v + 'px' : String(v);
    el.style[k] = val;
  }
}

function renderNode(vnode, pathKey, isSvg = false) {
  if (vnode === null || vnode === undefined || typeof vnode === 'boolean') {
    return document.createTextNode('');
  }
  if (typeof vnode === 'string' || typeof vnode === 'number') {
    return document.createTextNode(String(vnode));
  }
  if (Array.isArray(vnode)) {
    const frag = document.createDocumentFragment();
    vnode.forEach((child, i) => frag.appendChild(renderNode(child, pathKey + '.' + i, isSvg)));
    return frag;
  }

  const { type, props = {} } = vnode;

  if (type === Fragment || type === StrictMode) {
    const frag = document.createDocumentFragment();
    const children = props.children === undefined ? [] : Array.isArray(props.children) ? props.children : [props.children];
    children.forEach((child, i) => frag.appendChild(renderNode(child, pathKey + '.f' + i, isSvg)));
    return frag;
  }

  if (typeof type === 'function') {
    const storeKey = pathKey + ':' + (vnode.key ?? type.name ?? 'fn');
    let store = componentStore.get(storeKey);
    if (!store) {
      store = { hooks: [] };
      componentStore.set(storeKey, store);
    }
    const prevStore = currentHookState;
    const prevIdx = currentHookIndex;
    currentHookState = store;
    currentHookIndex = 0;
    let out;
    try {
      out = type(props);
    } finally {
      currentHookState = prevStore;
      currentHookIndex = prevIdx;
    }
    return renderNode(out, storeKey, isSvg);
  }

  const nextIsSvg = isSvg || SVG_TAGS.has(type);
  const el = nextIsSvg
    ? document.createElementNS('http://www.w3.org/2000/svg', type)
    : document.createElement(type);

  for (const [key, value] of Object.entries(props)) {
    if (key === 'children' || key === 'key' || value === undefined || value === null) continue;
    if (key === 'ref' && typeof value === 'object') {
      value.current = el;
    } else if (key === 'style') {
      applyStyle(el, value);
    } else if (key === 'className') {
      if (nextIsSvg) el.setAttribute('class', String(value));
      else el.className = String(value);
    } else if (key === 'htmlFor') {
      el.setAttribute('for', String(value));
    } else if (key === 'dangerouslySetInnerHTML' && value?.__html !== undefined) {
      el.innerHTML = String(value.__html);
    } else if (key.startsWith('on') && typeof value === 'function') {
      let eventName = key.slice(2).toLowerCase();
      if (eventName === 'doubleclick') eventName = 'dblclick';
      const tag = el.tagName;
      if (
        eventName === 'change' &&
        (tag === 'TEXTAREA' || (tag === 'INPUT' && el.type !== 'checkbox' && el.type !== 'radio' && el.type !== 'file'))
      ) {
        el.addEventListener('input', value);
      } else {
        el.addEventListener(eventName, value);
      }
    } else if (key === 'value' && ('value' in el)) {
      el.value = String(value);
    } else if (key === 'checked' && ('checked' in el)) {
      el.checked = Boolean(value);
    } else if (typeof value === 'boolean') {
      if (value) el.setAttribute(key, '');
    } else {
      el.setAttribute(key, String(value));
    }
  }

  const children = props.children === undefined ? [] : Array.isArray(props.children) ? props.children : [props.children];
  children.forEach((child, i) => el.appendChild(renderNode(child, pathKey + '.' + i, nextIsSvg)));
  return el;
}

export function createRoot(container) {
  let rootVNode = null;
  const rootObj = {
    render(vnode) {
      rootVNode = vnode;
      activeRoot = rootObj;
      rootObj.renderNow();
    },
    renderNow() {
      if (!rootVNode) return;
      const activeEl = document.activeElement;
      const activeTag = activeEl?.tagName;
      const activeName = activeEl?.getAttribute?.('name') || activeEl?.id || null;
      const selStart = typeof activeEl?.selectionStart === 'number' ? activeEl.selectionStart : null;

      pendingEffects = [];
      const dom = renderNode(rootVNode, 'root', false);
      container.replaceChildren(dom);

      if (activeName && (activeTag === 'INPUT' || activeTag === 'TEXTAREA')) {
        const match = container.querySelector('[name="' + CSS.escape(activeName) + '"], #' + CSS.escape(activeName));
        if (match) {
          match.focus();
          if (selStart !== null && typeof match.setSelectionRange === 'function') {
            try { match.setSelectionRange(selStart, selStart); } catch {}
          }
        }
      }

      const effects = pendingEffects.slice();
      pendingEffects = [];
      queueMicrotask(() => {
        for (const fn of effects) fn();
      });
    },
    unmount() {
      container.replaceChildren();
    },
  };
  return rootObj;
}

const React = {
  Fragment,
  StrictMode,
  createElement,
  useState,
  useReducer,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  createContext,
  useContext,
};

export default React;
`;
