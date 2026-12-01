const PROP_TO_ATTRIBUTE: Readonly<Record<string, string>> = {
  className: 'class',
  htmlFor: 'for',
  tabIndex: 'tabindex',
};

const RAW_HTML_ATTRIBUTES = new Set([
  'innerhtml',
  'outerhtml',
  'srcdoc',
]);

const URL_ATTRIBUTES = new Set([
  'action',
  'archive',
  'background',
  'cite',
  'classid',
  'codebase',
  'data',
  'dynsrc',
  'formaction',
  'href',
  'longdesc',
  'lowsrc',
  'manifest',
  'poster',
  'profile',
  'src',
  'usemap',
  'xlink:href',
  'xlinkhref',
]);

export function validateHtmlTagName(name: string): void {
  if (!/^[a-zA-Z][\w:.-]*$/.test(name)) {
    throw new TypeError('Invalid HTML tag');
  }
}

export function htmlAttributeName(prop: string): string {
  const name = PROP_TO_ATTRIBUTE[prop] ?? prop;
  if (!name || /[\s"'<>/=\u0000-\u001f]/.test(name)) {
    throw new TypeError('Invalid HTML attribute');
  }
  return name;
}

export function isHtmlEventAttribute(name: string): boolean {
  return name.length > 2 && name.slice(0, 2).toLowerCase() === 'on';
}

export function isRawHtmlAttribute(name: string): boolean {
  return RAW_HTML_ATTRIBUTES.has(name.toLowerCase());
}

export function isHtmlUrlAttribute(name: string): boolean {
  return URL_ATTRIBUTES.has(name.toLowerCase());
}

export function isSafeHtmlAttribute(name: string, value: string): boolean {
  if (isRawHtmlAttribute(name)) return false;
  if (!isHtmlUrlAttribute(name)) return true;
  const scheme = value.replace(/[\u0000-\u0020\u007f-\u009f]/g, '');
  return !/^(?:javascript|vbscript):/i.test(scheme);
}
