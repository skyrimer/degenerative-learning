/** @typedef {{id:string,name:string,short:string,pattern:RegExp}} BuiltInInterest */
/** @typedef {{id:string,name:string,terms:string[]}} CustomInterest */
/** @typedef {{ok:true,interest:CustomInterest}|{ok:false,error:string}} InterestResult */
const rules = {
  posttraining:/\b(post[ -]?train\w*|fine[ -]?tun\w*|distill\w*|supervised fine[ -]?tun\w*|sft|dpo|rlhf|rlvr|grpo|reinforcement learning from (human|ai) feedback|reward model\w*|preference optimi[sz]\w*|continual learning)\b/i,
  rl:/\b(reinforcement learning|rl|rlhf|rlvr|grpo|ppo|policy optimi[sz]\w*|policy gradient\w*|reward model\w*|reward hacking|verifiable rewards?)\b/i,
  distillation:/\b(distill\w*|teacher[ -]student|soft targets?)\b/i,
  software:/\b(software factor(?:y|ies)|coding agents?|coding (assistants?|harness\w*)|agentic (coding|software|engineering)|software engineering agents?|swe[ -]?(bench|rebench|agent)|bug report|code (review|generation)|claude code|codex|open[ -]?hands)\b/i,
  llms:/\b(llms?|language model\w*|transformers?|tokeniz\w*|gpt\w*|neural network\w*|pre.?training|post.?training|fine.?tun\w*|rlhf|reasoning models?)\b/i,
  evals:/\b(evals?|evaluat\w*|benchmarks?|hypothesis test\w*|llm(?:[ -]as[ -]a)?[ -]judge|grade ai|model grading|terminal.bench|swe[ -]?(re)?bench)\b/i,
  inference:/\b(inference|gpus?|tpus?|cuda|triton|kernels?|kv.cache|quantiz\w*|vllm|sglang|flash.?attention|speculative decod\w*)\b/i,
  agents:/\b(agents?|agentic|harness\w*|tool use|tool.call\w*|function.call\w*|model context protocol|mcp)\b/i,
  engineering:/\b(machine learning|ml systems?|mlops|distributed (systems?|training)|data pipelines?|spark|mapreduce|model deployment|large.scale (ai|ml)|pytorch|deep learning)\b/i,
  mathematics:/\b(mathematics|mathematical foundations|math for (ai|machine learning)|linear algebra|calculus|derivatives?|singular value decomposition|optimi[sz]ation|eigen\w*|matri[xc]\w*|gradient\w*|bayes\w*|probabilit\w*|statistic\w*|central limit|hypothesis test\w*|variance|regression|experimental design|markov|monte carlo|gaussian)\b/i,
  retrieval:/\b(rag|retrieval|embeddings?|rerank\w*|vector (search|database\w*)|semantic search)\b/i,
  alignment:/\b(alignment|rlhf|constitutional ai|reward model\w*|preference optimi[sz]\w*|dpo|human feedback|reward hacking)\b/i,
  trainingdata:/\b(synthetic data|training data|data (curation|quality|selection|mixture\w*)|data sets?|datasets?|deduplicat\w*)\b/i,
  memory:/\b(context engineering|context (windows?|management|compression)|agent memory|long[ -]term memory|prompt engineering|prompt cach\w*)\b/i,
  multiagent:/\b(multi[ -]?agent|sub[ -]?agents?|agent (swarms?|orchestration|coordination)|swarms?)\b/i,
  interpretability:/\b(interpretability|mechanistic|model debugging|sparse autoencoders?|feature attribution|activation steering|probing)\b/i,
  distributed:/\b(distributed (training|systems?)|model parallel\w*|data parallel\w*|tensor parallel\w*|pipeline parallel\w*|fsdp|deepspeed|scaling laws?)\b/i,
  compression:/\b(quantiz\w*|pruning|sparsity|model compression|low[ -]precision|low[ -]bit|gguf|gptq|awq)\b/i,
  finetuning:/\b(fine[ -]?tun\w*|supervised fine[ -]?tun\w*|sft|qlora|lora|peft|adapters?|low[ -]rank adaptation|model merging)\b/i,
  reasoning:/\b(reasoning|test[ -]time (compute|scaling)|inference[ -]time scaling|chain[ -]of[ -]thought|tree search|verifiable rewards?)\b/i,
  deployment:/\b(mlops|llmops|model (deployment|serving|monitoring)|observability|production (ml|llms?|machine learning)|model drift|model registr\w*)\b/i,
  statistics:/\b(statistic\w*|hypothesis test\w*|confidence intervals?|experimental design|variance|regression|central limit|a.b test\w*|causal inference|type (i|ii|1|2) errors?|p[ -]values?)\b/i,
  linearalgebra:/\b(linear algebra|eigen\w*|matri[xc]\w*|singular value|vectors?|calculus|derivatives?|gradient\w*|optimi[sz](ation|ers?)|momentum|weight decay)\b/i,
  probability:/\b(probabilit\w*|bayes\w*|gaussian|markov|monte carlo|entropy|information theory|random variables?)\b/i,
};

const interestDefinitions = [
  ['posttraining','Post-training','Post-training'],
  ['rl','Reinforcement learning','Reinforcement learning'],
  ['distillation','Distillation','Distillation'],
  ['software','Software factories','Software factories'],
  ['llms','Language models','LLMs'],
  ['evals','Evaluations & benchmarks','Benchmarks'],
  ['inference','Inference & GPUs','Inference'],
  ['agents','Agents & harnesses','Agents & harnesses'],
  ['engineering','ML engineering','ML engineering'],
  ['mathematics','AI fundamentals','AI fundamentals'],
  ['retrieval','RAG & retrieval','RAG & retrieval'],
  ['alignment','Alignment & reward models','Alignment'],
  ['trainingdata','Training & synthetic data','Training data'],
  ['memory','Context engineering & memory','Context & memory'],
  ['multiagent','Multi-agent systems','Multi-agent systems'],
  ['interpretability','Interpretability & debugging','Interpretability'],
  ['distributed','Distributed training & scaling','Distributed training'],
  ['compression','Model compression & quantization','Model compression'],
  ['finetuning','Fine-tuning & adapters','Fine-tuning'],
  ['reasoning','Reasoning & test-time compute','Reasoning'],
  ['deployment','ML deployment & monitoring','Deployment'],
  ['statistics','Statistics & experiment design','Statistics'],
  ['linearalgebra','Linear algebra & optimization','Linear algebra'],
  ['probability','Probability & information theory','Probability'],
];
/** @type {BuiltInInterest[]} */
export const topics=interestDefinitions.map(([id,name,short])=>({id,name,short,pattern:rules[id]}));
const excludedTitle=/\b(trailer|giveaway|sponsor\w*|merch|hiring|fundrais\w*)\b/i;
export function classifyTitle(title){
  if(excludedTitle.test(title))return [];
  return topics.filter(interest=>interest.pattern.test(title)).map(interest=>interest.id);
}
function normalizeText(text){
  return text.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu,' ').trim().replace(/\s+/g,' ');
}
/** @returns {InterestResult} */
export function createCustomInterest(nameInput,keywordsInput,existingInterests){
  const name=nameInput.trim();
  if(!name||name.length>60||!normalizeText(name))return {ok:false,error:'Enter an interest name with 1–60 characters.'};
  if(existingInterests.some(interest=>normalizeText(interest.name)===normalizeText(name)))return {ok:false,error:'This interest already exists. Select it from the list.'};
  const keywords=keywordsInput.trim()?keywordsInput.split(',').map(term=>term.trim()).filter(Boolean):[];
  if(keywordsInput.length>500||keywords.length>12||keywords.some(term=>term.length>80||!normalizeText(term)))return {ok:false,error:'Use up to 12 keywords or phrases, separated by commas.'};
  return {ok:true,interest:{id:`custom-${crypto.randomUUID()}`,name,terms:[...new Set([normalizeText(name),...keywords.map(normalizeText)])]}};
}
/** Parse browser storage before using interest IDs or terms in the interface. */
export function parseCustomInterests(value){
  if(!Array.isArray(value))return [];
  const parsed=[];
  for(const interest of value){
    if(!interest||typeof interest.id!=='string'||!/^custom-[a-zA-Z0-9-]{1,80}$/.test(interest.id)||typeof interest.name!=='string'||!interest.name.trim()||interest.name.trim().length>60||!normalizeText(interest.name)||!Array.isArray(interest.terms)||!interest.terms.length||interest.terms.length>13||interest.terms.some(term=>typeof term!=='string'||term.length>80||!normalizeText(term)))continue;
    if([...topics,...parsed].some(item=>item.id===interest.id||normalizeText(item.name)===normalizeText(interest.name)))continue;
    const terms=[...new Set([normalizeText(interest.name),...interest.terms.map(normalizeText)])];
    if(terms.length>13)continue;
    parsed.push({id:interest.id,name:interest.name.trim(),terms});
  }
  return parsed;
}
export function videoInterestIds(video,customInterests=[]){
  if(excludedTitle.test(video.title))return [];
  const text=video.kind==='selected'?`${video.title} ${video.why??''}`:video.title;
  const normalized=` ${normalizeText(text)} `;
  const explicit=(video.topics??[]).filter(id=>topics.some(interest=>interest.id===id));
  return [...new Set([...explicit,...classifyTitle(text),...customInterests.filter(interest=>interest.terms.some(term=>normalized.includes(` ${term} `))).map(interest=>interest.id)])];
}
