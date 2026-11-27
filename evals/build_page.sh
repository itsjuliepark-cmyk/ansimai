#!/bin/sh
# eval page = real engine + the reader's extraction and normalization code + the 21 cases and images
set -e
cd "$(dirname "$0")"
mkdir -p page/img
cp ../engine.js page/engine.js
cp evalcore.js page/evalcore.js
awk '/\/\* ---------- screens/{exit} {print}' ../src/reader.js > page/reader_core.js
cp img/*.jpg page/img/
node -e "
const C=require('./cases.js'); const man=require('./img/manifest.json');
const out=C.CASES.map(c=>({id:c.id,title:c.title,name:c.name,photo:!!c.photo,style:c.report.style||'gc',profile:c.profile,truth:c.truth,expect:c.expect,meas:c.report.meas,date:c.report.date,images:man[c.id],truthRaw:C.truthRaw(c)}));
require('fs').writeFileSync('page/cases.json',JSON.stringify({asOf:C.ASOF,cases:out}));
console.log('cases', out.length);"
