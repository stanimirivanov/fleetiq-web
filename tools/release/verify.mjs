import { verify } from './bundle.mjs';

console.log(JSON.stringify(verify(...process.argv.slice(2)).manifest));
