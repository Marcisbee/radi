import { bubbleError } from "./error.ts";
import {
  htmlAttributeName,
  isHtmlEventAttribute,
  isRawHtmlAttribute,
  isSafeHtmlAttribute,
} from "./html-policy.ts";
import { ATTRS, CLEANUP, REACTIVE_ATTRIBUTES } from "./symbols.ts";

type Observable<T> = {
  readonly value?: T;
  subscribe(cb: (v: T) => void): { unsubscribe(): void } | (() => void);
};
type Reactive<T> = (() => T) | Observable<T>;

const isFunc = (v: any): v is Function => typeof v === "function";
const isObs = <T>(v: any): v is Observable<T> =>
  v && typeof v === "object" && "subscribe" in v && isFunc(v.subscribe);

const markReactive = (el: HTMLElement) => {
  if (!el.hasAttribute("_r")) {
    el.setAttribute("_r", "");
    el.addEventListener("update", () => {
      const fns = (el as any)[REACTIVE_ATTRIBUTES] as Function[] ?? [];
      for (const fn of fns) fn();
    });
  }
};

const unmarkReactive = (el: HTMLElement) => {
  if (el.hasAttribute("_r") && !(el as any)[REACTIVE_ATTRIBUTES]?.length) {
    el.removeAttribute("_r");
    el.removeEventListener("update", () => {});
  }
};

export function setProps(el: HTMLElement, propsNew: Record<string, any>) {
  const style = el.style;
  const old = (el as any)[ATTRS] ?? {};
  (el as any)[ATTRS] = propsNew;

  // cleanup removed props
  for (const k in old) {
    if (k in propsNew) continue;
    const attrName = htmlAttributeName(k);
    if (k === "style") style.cssText = "";
    else if (isHtmlEventAttribute(attrName)) {
      (el as any)[k.toLowerCase()] = null;
    } else if (k === "className" || k === "htmlFor") {
      (el as any)[k] = k === "className" ? "" : null;
    } else el.removeAttribute(attrName);
  }

  // reactive storage (filter old reactives)
  const reacts: Function[] = (el as any)[REACTIVE_ATTRIBUTES] = [];
  const cleanup: Function[] = [];

  // apply new/updated props
  for (const key in propsNew) {
    const vNew = propsNew[key];
    const vOld = old[key];
    const attrName = htmlAttributeName(key);
    if (vNew === vOld) continue;

    const subscribeObs = (
      obs: Observable<unknown>,
      fn: (v: unknown) => void,
    ) => {
      const sub = obs.subscribe(fn as (v: unknown) => void);
      cleanup.push(typeof sub === "function" ? sub : sub.unsubscribe);
    };

    // style object
    if (key === "style" && vNew != null) {
      // style as plain object: per-property reactive/observable
      if (typeof vNew === "object" && !isObs(vNew)) {
        const sOld = vOld ?? {};
        const sNew = vNew;

        for (const sk in sOld) if (!(sk in sNew)) style.removeProperty(sk);
        for (const sk in sNew) {
          const val = sNew[sk];
          const setter = (v: any) => {
            v == null ? style.removeProperty(sk) : (style as any)[sk] = v;
          };
          if (isFunc(val)) {
            const fn = () => {
              try {
                return setter(val(el));
              } catch (error) {
                if (el.isConnected) bubbleError(error, el, "attr:" + key);
                else {queueMicrotask(() =>
                    bubbleError(error, el, "attr:" + key)
                  );}
              }
            };
            reacts[reacts.push(fn) - 1]();
          } else if (isObs(val)) {
            subscribeObs(val, setter);
          } else if (sOld[sk] !== val) {
            (style as any)[sk] = val ?? "";
          }
        }
        continue;
      }

      // style as whole reactive/observable object, including nested reactives
      const applyStyleObj = (s: any) => {
        if (!s || typeof s !== "object") {
          style.cssText = "";
          return;
        }
        const sOld = vOld ?? {};
        const sNew = s;
        for (const sk in sOld) if (!(sk in sNew)) style.removeProperty(sk);
        for (const sk in sNew) {
          const val = sNew[sk];
          const setter = (v: any) => {
            v == null ? style.removeProperty(sk) : (style as any)[sk] = v;
          };
          if (isFunc(val)) {
            const fn = () => {
              try {
                return setter(val(el));
              } catch (error) {
                if (el.isConnected) bubbleError(error, el, "attr:" + key);
                else {queueMicrotask(() =>
                    bubbleError(error, el, "attr:" + key)
                  );}
              }
            };
            reacts[reacts.push(fn) - 1]();
          } else if (isObs(val)) {
            subscribeObs(val, setter);
          } else {
            setter(val);
          }
        }
      };

      if (isFunc(vNew)) {
        const fn = () => {
          try {
            return applyStyleObj(vNew(el));
          } catch (error) {
            if (el.isConnected) bubbleError(error, el, "attr:" + key);
            else queueMicrotask(() => bubbleError(error, el, "attr:" + key));
          }
        };
        reacts[reacts.push(fn) - 1]();
        continue;
      }

      if (isObs(vNew)) {
        subscribeObs(vNew, applyStyleObj);
        continue;
      }
    }

    // special DOM properties
    if (
      key === "className" || key === "value" || key === "checked" ||
      key === "htmlFor"
    ) {
      const setter = (v: any) => {
        (el as any)[key] = v ??
          (key === "className" ? "" : key === "checked" ? false : null);
      };
      if (isFunc(vNew)) {
        const fn = () => {
          try {
            return setter(vNew(el));
          } catch (error) {
            if (el.isConnected) bubbleError(error, el, "attr:" + key);
            else queueMicrotask(() => bubbleError(error, el, "attr:" + key));
          }
        };
        reacts[reacts.push(fn) - 1]();
      } else if (isObs(vNew)) {
        subscribeObs(vNew, setter);
      } else {
        (el as any)[key] = vNew ??
          (key === "className" ? "" : key === "checked" ? false : null);
      }
      continue;
    }

    // event handlers
    if (isHtmlEventAttribute(attrName)) {
      (el as any)[key.toLowerCase()] = isFunc(vNew) ? vNew : null;
      continue;
    }

    // default: attribute
    const setter = (v: any) => {
      if (v == null || v === false) el.removeAttribute(attrName);
      else if (v === true) el.setAttribute(attrName, "");
      else {
        const text = String(v);
        if (isSafeHtmlAttribute(attrName, text)) {
          el.setAttribute(attrName, text);
        } else {
          el.removeAttribute(attrName);
        }
      }
    };
    if (isRawHtmlAttribute(attrName)) {
      el.removeAttribute(attrName);
      continue;
    }
    if (isFunc(vNew)) {
      const fn = () => {
        try {
          return setter(vNew(el));
        } catch (error) {
          if (el.isConnected) bubbleError(error, el, "attr:" + key);
          else queueMicrotask(() => bubbleError(error, el, "attr:" + key));
        }
      };
      reacts[reacts.push(fn) - 1]();
    } else if (isObs(vNew)) {
      subscribeObs(vNew, setter);
    } else setter(vNew);
  }

  // manage listener & cleanup old subs
  if (reacts.length || cleanup.length) markReactive(el);
  else unmarkReactive(el);

  // cleanup previous unsubscribes
  for (const unsub of ((el as any)[CLEANUP] ?? [])) unsub();
  (el as any)[CLEANUP] = cleanup;
}
