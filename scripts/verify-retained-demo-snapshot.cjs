/** Only a complete allowlisted existing snapshot may survive an upstream outage. */
const fs=require('node:fs'),{validateSnapshot}=require('./demo-numbers-schema.cjs');
const original=fs.readFileSync('demo/production-numbers.json','utf8'),snapshot=JSON.parse(original);
if(snapshot.source!=='production-numbers'||snapshot.personalData!=='synthetic'||!Number.isFinite(Date.parse(snapshot.capturedAt))||!Array.isArray(snapshot.periods)||!snapshot.periods.length)throw Error('A verified retained snapshot is required');
validateSnapshot(snapshot);
if(fs.readFileSync('demo/production-numbers.json','utf8')!==original)throw Error('Retained snapshot changed');
console.log('Retained snapshot verified; capturedAt and values unchanged.');
