// Pretrains the toy base model once and ships its weights, so every browser starts from the same model.
const T=require('../toy.js'),fs=require('fs'),path=require('path');
const m=T.pretrain(),o={};for(const k in m)o[k]=Array.from(m[k],v=>+v.toFixed(5));
fs.writeFileSync(path.join(__dirname,'../base.js'),'/* The toy base model, trained once by tools/make_base.js. */\nself.BASE = '+JSON.stringify(o)+';\n');
