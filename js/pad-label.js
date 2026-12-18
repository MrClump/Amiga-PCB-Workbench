// Pad tooltip label (issue #59): what the pointer-following tooltip says about a
// component pad. Shared by every board; it reads only the pad's own source record.
//
// - Most parts: designation, pin number and the pin function from the source
//   pin record, e.g. "38 (CCKQ)" gives "U2 · Pin 38 · CCKQ".
// - Capacitors, resistors and diodes: the component value instead of the pin
//   function, with the part-type word dropped, e.g. "Capacitor 47pF" gives
//   "E692C · Pin 2 · 47pF".
// - Polarised parts (diodes and electrolytic or tantalum capacitors) keep the
//   pin's polarity beside the pin number, e.g. "D573 · Pin 1 (POS) · 1N4001".
// - A passive whose source value is missing or only a placeholder ("*", "??")
//   falls back to the pin function.
// Classic script: defines window.PCBPadLabel. It has no DOM or board access.
(function(){
 'use strict';
 // The value's first word(s) name the part type in every registered board's
 // source, in title case or (A2000 Remake) lower case. Filters, ferrite beads,
 // inductors and crystals are deliberately not included: they keep the pin function.
 const PASSIVE_VALUE=/^(resistor pack|resistor|jump-res|capacitor|electrolytic|tantalum|varicap|variable capacitor|diode|zener)(?:\s+(.*))?$/i;
 const POLARISED=new Set(['electrolytic','tantalum','diode','zener']);
 const POLARITY_FUNCTION=/^(POS|NEG|\+|-|−)$/i;
 const PLACEHOLDER_VALUE=/^[*?]+$/;

 function pinParts(pinInfo){
  const m=String(pinInfo||'').match(/^\s*(.*?)\s*\((.*?)\)\s*$/);
  return m?{number:m[1].trim(),function:m[2].trim()}:{number:String(pinInfo||'').trim(),function:''};
 }
 // A function that only repeats the pin number ("34 (34)", "pin1 (1)") or says
 // "PIN" adds nothing, so it is not shown.
 function usefulFunction(pin){
  const fn=pin.function;
  if(!fn||/^pin$/i.test(fn))return '';
  const number=pin.number.replace(/^pin\s*/i,'');
  return fn===pin.number||fn===number?'':fn;
 }
 function passiveValue(value){
  const m=String(value||'').trim().match(PASSIVE_VALUE);
  if(!m)return null;
  const type=m[1].toLowerCase(),rest=(m[2]||'').trim();
  return {type,value:rest&&!PLACEHOLDER_VALUE.test(rest)?rest:'',polarised:POLARISED.has(type)};
 }
 // Returns the label's parts: `prefix` ("U2 · Pin 38" or "D573 · Pin 1 (POS)")
 // and `detail` (the function or value; empty when there is nothing to add).
 function parts(row){
  const pin=pinParts(row&&row.pinInfo);
  const name=String(row&&row.name||'');
  let prefix=`${name} · Pin ${pin.number||'—'}`,detail=usefulFunction(pin);
  const passive=passiveValue(row&&row.value);
  if(passive&&passive.value){
   detail=passive.value;
   if(passive.polarised&&POLARITY_FUNCTION.test(pin.function))prefix+=` (${pin.function})`;
  }
  return {prefix,detail};
 }
 function text(row){const p=parts(row);return p.detail?`${p.prefix} · ${p.detail}`:p.prefix;}
 window.PCBPadLabel={parts,text,pinParts,passiveValue};
})();
