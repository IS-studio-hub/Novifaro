// The studio doesn't want long dashes in Novi's writing. The prompt asks for that; this guarantees it.
const LONG = '\u2012\u2013\u2014\u2015';
const HELD = new RegExp(`[\\s\\d${LONG}]+$`);

export const plainDashes = (text) => text
  .replace(new RegExp(`(\\d)[^\\S\\n]*[${LONG}][^\\S\\n]*(?=\\d)`, 'g'), '$1-') // ranges: 2-4 weeks
  .replace(new RegExp(`(^|\\n)([^\\S\\n]*)[${LONG}]+[^\\S\\n]*`, 'g'), '$1$2- ') // a dash used as a bullet
  .replace(new RegExp(`([,.;:!?])[^\\S\\n]*[${LONG}]+[^\\S\\n]*`, 'g'), '$1 ')
  .replace(new RegExp(`[^\\S\\n]*[${LONG}]+[^\\S\\n]*(?=\\n|$)`, 'g'), '')
  .replace(new RegExp(`[^\\S\\n]*[${LONG}]+[^\\S\\n]*`, 'g'), ', ');

/** For streamed text: holds back an ending that might be part of a dash until the next piece arrives. */
export function dashFilter(emit) {
  let held = '', last = '\n';
  const send = (raw) => {
    // The previous character decides whether a dash starts a line or follows punctuation.
    const out = plainDashes(last + raw).slice(last.length);
    if (raw) last = raw.at(-1);
    if (out) emit(out);
  };
  return {
    write(piece) {
      const text = held + piece;
      held = text.match(HELD)?.[0] ?? '';
      const ready = held ? text.slice(0, -held.length) : text;
      if (ready) send(ready);
    },
    end() { const rest = held; held = ''; if (rest) send(rest); },
  };
}
