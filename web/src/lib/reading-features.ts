export function readingFeatures(text:string,known:Iterable<string>){
 const words=text.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g)??[],vocabulary=new Set(known);
 const sentences=(text.match(/[^.!?]+[.!?]?/g)??[]).filter(s=>/[a-z]/i.test(s));
 const connectors=words.filter(w=>['because','although','however','therefore','unless','while','whereas','since'].includes(w)).length;
 return {words:words.length,sentences:sentences.length,averageSentence:Math.round(words.length/Math.max(1,sentences.length)),evidencedCoverage:words.length?Math.round(words.filter(w=>vocabulary.has(w)).length/words.length*100):0,connectors,unique:new Set(words).size};
}
