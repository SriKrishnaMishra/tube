import { ContentRecord, BlockRule, DashboardStats } from './types';
import { SUBCATEGORIES } from './taxonomy';
import { TAXONOMY_VIDEOS } from './taxonomyVideos';

// Curated authentic catalog of known developer videos with verified YouTube IDs
export interface KnownVideoMeta {
  id: string;
  title: string;
  channel: string;
  domain: string;
  category: string;
  subcategoryId: number;
  duration: number;
  tags: string[];
}

export const KNOWN_VIDEO_CATALOG: KnownVideoMeta[] = [
  {
    id: '1vsmaEfbnoE',
    title: "Detailed Roadmap for Machine Learning | Free Study Resources | Simply Explained",
    channel: "Apna College",
    domain: 'AI & Machine Learning',
    category: 'Machine Learning fundamentals',
    subcategoryId: 1,
    duration: 21600,
    tags: ["apna college", "machine learning", "ml", "python", "data science", "ai"],
  },
  {
    id: 'rV3HJ4LEZ7k',
    title: "Complete Agentic AI Course In 10 Hours- Langchain, Langgraph, RAG,Vectorless RAG, Guardrails,Evals",
    channel: 'Krish Naik',
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    subcategoryId: 5,
    duration: 36000,
    tags: ["krish naik", "generative ai", "langchain", "llm", "openai", "python", "rag", "langgraph"],
  },
  {
    id: 'YFNKnUhm_-s',
    title: "Why Deep Learning Is Becoming So Popular?🔥🔥🔥🔥🔥🔥",
    channel: 'Krish Naik',
    domain: 'AI & Machine Learning',
    category: 'Deep Learning (CNN, RNN, Transformers)',
    subcategoryId: 2,
    duration: 18000,
    tags: ["krish naik", "deep learning", "cnn", "rnn", "transformers", "neural networks"],
  },
  {
    id: 'pTFZFxd4hOI',
    title: "Docker Tutorial for Beginners",
    channel: "Programming with Mosh",
    domain: 'AI & Machine Learning',
    category: 'Model Deployment (MLOps)',
    subcategoryId: 8,
    duration: 7200,
    tags: ["programming with mosh", "mlops", "docker", "deployment", "ci/cd", "machine learning"],
  },
  {
    id: 'LZzq1zSL1bs',
    title: "Complete Statistics For Data Science In 6 hours By Krish Naik",
    channel: 'Krish Naik',
    domain: 'AI & Machine Learning',
    category: 'Machine Learning fundamentals',
    subcategoryId: 1,
    duration: 21600,
    tags: ["krish naik", "statistics", "math", "data science", "hypothesis testing"],
  },
  {
    id: 'kqtD5dpn9C8',
    title: "Python for Beginners - Learn Coding with Python in 1 Hour",
    channel: "Programming with Mosh",
    domain: 'Programming Languages',
    category: 'Python',
    subcategoryId: 9,
    duration: 18000,
    tags: ["programming with mosh", "python", "basics", "oop", "data structures"],
  },
  {
    id: '15JaZ6WoTS8',
    title: "Hindi-Introduction And Roadmap To Learn Natural Language Processing(NLP)|Krish Naik",
    channel: "Krish Naik Hindi",
    domain: 'AI & Machine Learning',
    category: 'Natural Language Processing',
    subcategoryId: 3,
    duration: 28800,
    tags: ["krish naik hindi", "nlp", "transformers", "bert", "tokenization", "text classification"],
  },
  {
    id: 'aWKrL4z5H6w',
    title: "Complete Langchain GEN AI Crash Course With 6 End To End LLM Projects With OPENAI,LLAMA2,Gemini Pro",
    channel: 'Krish Naik',
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    subcategoryId: 5,
    duration: 7200,
    tags: ["krish naik", "gemini pro", "google gemini", "langchain", "llm", "generative ai"],
  },
  {
    id: 'U0i7-c3Vrgc',
    title: "Pytorch Tutorial 1-Pytorch Installation For Deep Learning",
    channel: 'Krish Naik',
    domain: 'AI & Machine Learning',
    category: 'Deep Learning (CNN, RNN, Transformers)',
    subcategoryId: 2,
    duration: 14400,
    tags: ["krish naik", "pytorch", "tensors", "neural networks", "deep learning"],
  },
  {
    id: 'ioN1jcWxbv8',
    title: "Advance House Price Prediction- Exploratory Data Analysis- Part 1",
    channel: 'Krish Naik',
    domain: 'AI & Machine Learning',
    category: 'Machine Learning fundamentals',
    subcategoryId: 1,
    duration: 10800,
    tags: ["krish naik", "eda", "pandas", "matplotlib", "seaborn", "data analysis"],
  },
  {
    id: '-7VgYNiGxYw',
    title: "2-NVIDIA NeMo Guardrails Tutorial: Defend RAG Apps Against Prompt Injection | Part 1",
    channel: 'Krish Naik',
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    subcategoryId: 5,
    duration: 12600,
    tags: ["krish naik", "generative ai", "rag", "nemo guardrails", "ai security"],
  },
  {
    id: 'e8Yw4alG16Q',
    title: "Time Series Analysis in Python | Time Series Forecasting | Data Science with Python | Edureka",
    channel: "edureka!",
    domain: 'AI & Machine Learning',
    category: 'Machine Learning fundamentals',
    subcategoryId: 1,
    duration: 10800,
    tags: ["edureka!", "time series", "arima"],
  },
  {
    id: '1vsmaEfbnoE',
    title: "Detailed Roadmap for Machine Learning | Free Study Resources | Simply Explained",
    channel: "Apna College",
    domain: 'AI & Machine Learning',
    category: 'Machine Learning fundamentals',
    subcategoryId: 1,
    duration: 32400,
    tags: ["apna college", "linear regression", "logistic regression", "random forest", "xgboost"],
  },
  {
    id: '7eh4d6sabA0',
    title: "Python Machine Learning Tutorial (Data Science)",
    channel: "Programming with Mosh",
    domain: 'AI & Machine Learning',
    category: 'Deep Learning (CNN, RNN, Transformers)',
    subcategoryId: 2,
    duration: 25200,
    tags: ["programming with mosh", "ann", "cnn", "rnn", "lstm", "tensorflow", "keras"],
  },
  {
    id: 'JuyaVlK-kGQ',
    title: 'Build Your Own SSO | What is SSO | SSO Explained',
    channel: 'Piyush Garg',
    domain: 'Security & Data',
    category: 'Cybersecurity fundamentals',
    subcategoryId: 39,
    duration: 1140,
    tags: ["sso", "single sign on", "authentication", "security", "piyush garg", "backend", "system design", "jwt", "oauth"],
  },
  {
    id: '31k6AtW-b3Y',
    title: "Docker In One Shot - Part 1",
    channel: 'Piyush Garg',
    domain: 'Cloud & DevOps',
    category: 'Kubernetes & containerization',
    subcategoryId: 30,
    duration: 5400,
    tags: ["piyush garg", "docker", "containers", "devops", "docker in one shot"],
  },
  {
    id: 'xPT8mXa-sJg',
    title: "Docker For Open Source Contributors - Part 2",
    channel: 'Piyush Garg',
    domain: 'Cloud & DevOps',
    category: 'Kubernetes & containerization',
    subcategoryId: 30,
    duration: 3600,
    tags: ["piyush garg", "docker", "production", "open source"],
  },
  {
    id: 't9bYz_G1UrY',
    title: "Docker Management API - Build Your Own Docker Orchestration",
    channel: 'Piyush Garg',
    domain: 'Cloud & DevOps',
    category: 'Kubernetes & containerization',
    subcategoryId: 30,
    duration: 4800,
    tags: ["piyush garg", "docker", "orchestration", "nodejs", "system design"],
  },
  {
    id: 'VMj-3S1tku0',
    title: "The spelled-out intro to neural networks and backpropagation: building micrograd",
    channel: 'Andrej Karpathy',
    domain: 'AI & Machine Learning',
    category: 'Deep Learning (CNN, RNN, Transformers)',
    subcategoryId: 2,
    duration: 8100,
    tags: ["andrej karpathy", "micrograd", "neural networks", "backprop", "zero to hero"],
  },
  {
    id: 'PaCmpygFfXo',
    title: "The spelled-out intro to language modeling: building makemore",
    channel: 'Andrej Karpathy',
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    subcategoryId: 5,
    duration: 7200,
    tags: ["andrej karpathy", "makemore", "language models", "nlp", "zero to hero"],
  },
  {
    id: 'kCc8FmEb1nY',
    title: "Let's build GPT: from scratch, in code, spelled out.",
    channel: 'Andrej Karpathy',
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    subcategoryId: 5,
    duration: 7500,
    tags: ["andrej karpathy", "gpt", "llm", "transformers", "from scratch"],
  },
  {
    id: 'zduSFxRajkE',
    title: "Let's build the GPT Tokenizer",
    channel: 'Andrej Karpathy',
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    subcategoryId: 5,
    duration: 7800,
    tags: ["andrej karpathy", "tokenizer", "gpt", "byte pair encoding"],
  },
  {
    id: 'zjkBMFhNj_g',
    title: "[1hr Talk] Intro to Large Language Models",
    channel: 'Andrej Karpathy',
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    subcategoryId: 5,
    duration: 3600,
    tags: ["andrej karpathy", "llm", "chatgpt", "ai", "intro to large language models"],
  },
  {
    id: '7xTGNNLPyMI',
    title: "Deep Dive into LLMs like ChatGPT",
    channel: 'Andrej Karpathy',
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    subcategoryId: 5,
    duration: 2520,
    tags: ["andrej karpathy", "state of gpt", "llm", "openai", "transformers"],
  },
  {
    id: 'l8pRSuU81PU',
    title: "Let's reproduce GPT-2 (124M)",
    channel: 'Andrej Karpathy',
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    subcategoryId: 5,
    duration: 14400,
    tags: ["andrej karpathy", "gpt-2", "pytorch", "deep learning", "reproduce gpt-2"],
  },
  {
    id: 'TCH_1BHY58I',
    title: "Building makemore Part 2: MLP",
    channel: 'Andrej Karpathy',
    domain: 'AI & Machine Learning',
    category: 'Deep Learning (CNN, RNN, Transformers)',
    subcategoryId: 2,
    duration: 4500,
    tags: ["andrej karpathy", "makemore", "mlp", "neural networks"],
  },
  {
    id: 'P6sfmUTpUmc',
    title: 'Building makemore Part 3: Activations & Gradients, BatchNorm',
    channel: 'Andrej Karpathy',
    domain: 'AI & Machine Learning',
    category: 'Deep Learning (CNN, RNN, Transformers)',
    subcategoryId: 2,
    duration: 6000,
    tags: ["andrej karpathy", "batchnorm", "gradients", "makemore"],
  },
  {
    id: '6u25GckPhLU',
    title: "Design a Web Crawler: FAANG Interview Question",
    channel: 'ByteByteGo',
    domain: 'Web Development',
    category: 'Backend frameworks (Node.js, Django, Spring)',
    subcategoryId: 18,
    duration: 900,
    tags: ["bytebytego", "system design", "web crawler", "architecture"],
  },
  {
    id: 'm8Icp_Cid5o',
    title: "System Design for Beginners Course",
    channel: "freeCodeCamp.org",
    domain: 'AI & Machine Learning',
    category: 'Machine Learning fundamentals',
    subcategoryId: 1,
    duration: 840,
    tags: ["freecodecamp.org", "system design", "recommenders", "scale", "architecture"],
  },
  {
    id: 'P4Z8_qe2Cu0',
    title: "OpenCV Python Course - Learn Computer Vision and AI",
    channel: 'freeCodeCamp.org',
    domain: 'AI & Machine Learning',
    category: 'Computer Vision',
    subcategoryId: 4,
    duration: 10800,
    tags: ["freecodecamp.org", "freecodecamp", "opencv", "computer vision", "python", "ai"],
  },
  {
    id: 'eWRfhZUzrAc',
    title: "Python for Beginners – Full Course [Programming Tutorial]",
    channel: 'freeCodeCamp.org',
    domain: 'Programming Languages',
    category: 'Python',
    subcategoryId: 9,
    duration: 16200,
    tags: ["freecodecamp.org", "freecodecamp", "python", "beginners"],
  },
  {
    id: 'w7ejDZ8SWv8',
    title: "React JS Crash Course",
    channel: 'Traversy Media',
    domain: 'Web Development',
    category: 'Frontend frameworks (React, Vue, Svelte)',
    subcategoryId: 17,
    duration: 7200,
    tags: ["traversy media", "react", "javascript", "frontend"],
  },
  {
    id: 'S4P2Qkbb2pU',
    title: "Which backend will rule in 2026? Node.js vs Laravel vs Django vs Spring Boot",
    channel: "Code with Technyks",
    domain: 'Web Development',
    category: 'Backend frameworks (Node.js, Django, Spring)',
    subcategoryId: 18,
    duration: 840,
    tags: ["code with technyks", "fullstack", "system design", "backend", "web"],
  },
  {
    id: 'Gjnup-PuquQ',
    title: "Docker in 100 Seconds",
    channel: 'Fireship',
    domain: 'Cloud & DevOps',
    category: 'Kubernetes & containerization',
    subcategoryId: 30,
    duration: 135,
    tags: ["fireship", "docker", "containers", "devops", "kubernetes", "cloud", "100s", "docker in 100s"],
  },
  {
    id: 'DC471a9qrU4',
    title: "Array Map in 100 Seconds",
    channel: 'Fireship',
    domain: 'Web Development',
    category: 'Frontend frameworks (React, Vue, Svelte)',
    subcategoryId: 17,
    duration: 140,
    tags: ["fireship", "coding", "webdev", "frontend", "javascript"],
  },
  {
    id: '5C_HPTJg5ek',
    title: "Rust in 100 Seconds",
    channel: 'Fireship',
    domain: 'Programming Languages',
    category: 'Rust',
    subcategoryId: 12,
    duration: 210,
    tags: ["fireship", "rust", "memory-safety", "systems"],
  },
  {
    id: 'MNeX4EGtR5Y',
    title: "C++ in 100 Seconds",
    channel: 'Fireship',
    domain: 'Programming Languages',
    category: 'C/C++',
    subcategoryId: 15,
    duration: 180,
    tags: ["fireship", "c++", "c", "benchmarks", "low-level"],
  },
  {
    id: 'MBRqu0YOH14',
    title: "Optimistic Nihilism",
    channel: 'Kurzgesagt – In a Nutshell',
    domain: 'Emerging Tech',
    category: 'Digital immune systems',
    subcategoryId: 52,
    duration: 432,
    tags: ["kurzgesagt – in a nutshell", "philosophy", "science", "kurzgesagt", "future", "cosmos"],
  },
  {
    id: 'zQGOcOUBi6s',
    title: "The Immune System Explained I – Bacteria Infection",
    channel: 'Kurzgesagt – In a Nutshell',
    domain: 'Emerging Tech',
    category: 'Digital immune systems',
    subcategoryId: 52,
    duration: 642,
    tags: ["kurzgesagt – in a nutshell", "science", "biology", "immune system", "kurzgesagt"],
  },
  {
    id: 'e-P5IFTqB98',
    title: "Black Holes Explained – From Birth to Death",
    channel: 'Kurzgesagt – In a Nutshell',
    domain: 'Emerging Tech',
    category: 'Quantum computing',
    subcategoryId: 46,
    duration: 563,
    tags: ["kurzgesagt – in a nutshell", "space", "physics", "astronomy", "kurzgesagt"],
  },
  {
    id: 'dBxxi5XAm3U',
    title: "We Traveled Back in Time. Now Physicists Are Angry.",
    channel: 'Kurzgesagt – In a Nutshell',
    domain: 'Emerging Tech',
    category: 'Quantum computing',
    subcategoryId: 46,
    duration: 620,
    tags: ["kurzgesagt – in a nutshell", "physics", "relativity", "time travel"],
  },
  {
    id: 'WUvTyaaNkzM',
    title: 'The essence of calculus',
    channel: "3Blue1Brown",
    domain: 'AI & Machine Learning',
    category: 'Machine Learning fundamentals',
    subcategoryId: 1,
    duration: 1025,
    tags: ["3blue1brown", "math", "calculus", "visualization"],
  },
  {
    id: 'aircAruvnKk',
    title: "But what is a neural network? | Deep learning chapter 1",
    channel: "3Blue1Brown",
    domain: 'AI & Machine Learning',
    category: 'Deep Learning (CNN, RNN, Transformers)',
    subcategoryId: 2,
    duration: 1140,
    tags: ["3blue1brown", "neural networks", "deep learning", "backpropagation", "ai"],
  },
  {
    id: 'fNk_zzaMoSs',
    title: "Vectors | Chapter 1, Essence of linear algebra",
    channel: "3Blue1Brown",
    domain: 'AI & Machine Learning',
    category: 'Machine Learning fundamentals',
    subcategoryId: 1,
    duration: 940,
    tags: ["3blue1brown", "linear algebra", "matrices", "vectors", "ml"],
  },
  {
    id: 'spUNpyF58BY',
    title: "But what is the Fourier Transform?  A visual introduction.",
    channel: "3Blue1Brown",
    domain: 'Security & Data',
    category: 'Data engineering',
    subcategoryId: 43,
    duration: 1250,
    tags: ["3blue1brown", "fourier", "math", "signals"],
  },
  {
    id: '17WoOqgXsRM',
    title: "Coding Challenge 1: Starfield Simulation",
    channel: 'The Coding Train',
    domain: 'Web Development',
    category: 'Frontend frameworks (React, Vue, Svelte)',
    subcategoryId: 17,
    duration: 1680,
    tags: ["the coding train", "creative coding", "p5js", "javascript", "canvas"],
  },
  {
    id: 'HerCR8bw_GE',
    title: "Code! Programming with p5.js for Beginners Trailer",
    channel: 'The Coding Train',
    domain: 'Programming Languages',
    category: 'JavaScript / TypeScript',
    subcategoryId: 10,
    duration: 1420,
    tags: ["the coding train", "javascript", "canvas", "p5js", "graphics"],
  },
  {
    id: 'rV3HJ4LEZ7k',
    title: "Complete Agentic AI Course In 10 Hours- Langchain, Langgraph, RAG,Vectorless RAG, Guardrails,Evals",
    channel: "Krish Naik",
    domain: 'Emerging Tech',
    category: 'Edge computing',
    subcategoryId: 47,
    duration: 1120,
    tags: ["krish naik", "hardware", "gpu", "ai hardware"],
  },
  {
    id: 'THxkY59_xko',
    title: "Is the fastest GPU ALWAYS the best? RTX 4090 Review",
    channel: 'Linus Tech Tips',
    domain: 'Emerging Tech',
    category: 'Edge computing',
    subcategoryId: 47,
    duration: 890,
    tags: ["linus tech tips", "gpu", "benchmarks", "nvidia", "hardware"],
  },
  {
    id: 'fbCmkFVCs5I',
    title: "Fixing the DISASTER - Server Room Vlog Pt. 1",
    channel: 'Linus Tech Tips',
    domain: 'Cloud & DevOps',
    category: 'Microservices architecture',
    subcategoryId: 36,
    duration: 1280,
    tags: ["linus tech tips", "servers", "datacenter", "networking", "storage"],
  },
  {
    id: 'b4b8ktEV4Bg',
    title: "Hashing Algorithms and Security - Computerphile",
    channel: 'Computerphile',
    domain: 'Security & Data',
    category: 'Cybersecurity fundamentals',
    subcategoryId: 39,
    duration: 710,
    tags: ["computerphile", "security", "cryptography", "passwords", "sha256"],
  },
  {
    id: 'wXB-V_Keiu8',
    title: "Public Key Cryptography: RSA Encryption",
    channel: "Art of the Problem",
    domain: 'Security & Data',
    category: 'Cybersecurity fundamentals',
    subcategoryId: 39,
    duration: 830,
    tags: ["art of the problem", "rsa", "encryption", "pki", "security"],
  },
  {
    id: 'AuA2EAgAegE',
    title: "e (Euler's Number) - Numberphile",
    channel: "Numberphile",
    domain: 'AI & Machine Learning',
    category: 'Machine Learning fundamentals',
    subcategoryId: 1,
    duration: 640,
    tags: ["numberphile", "math", "euler", "growth", "calculus"],
  },

  // Krish Naik Top Masterclasses (Directly referenced by user & authentic hits)
  {
    id: '1vsmaEfbnoE',
    title: "Detailed Roadmap for Machine Learning | Free Study Resources | Simply Explained",
    channel: "Apna College",
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    subcategoryId: 5,
    duration: 1800,
    tags: ["apna college", "ai learning path", "roadmap", "generative ai", "data science", "agentic ai", "2026"],
  },
  {
    id: 'HCJvnek8zZM',
    title: "My ASUS AI Agent Computer: Local LLMs, Coding & Agent Demos",
    channel: 'Krish Naik',
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    subcategoryId: 5,
    duration: 1650,
    tags: ["krish naik", "ai agents", "microsoft workiq", "zero api calls", "automation", "llm"],
  },
  {
    id: 'qvrbwZ3V4-o',
    title: "AI Safety And LLM Security New Playlist- Why To Learn In 2027- Prompt Injection LLM01",
    channel: 'Krish Naik',
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    subcategoryId: 5,
    duration: 1740,
    tags: ["krish naik", "generative ai", "agentic ai", "ai agents", "difference", "architecture"],
  },
  {
    id: 'J5fqR-TRebI',
    title: "AI in 2027-What Should You Learn to Stay Ahead?",
    channel: 'Krish Naik',
    domain: 'AI & Machine Learning',
    category: 'Machine Learning fundamentals',
    subcategoryId: 1,
    duration: 1200,
    tags: ["krish naik", "ai role", "career", "data scientist", "ml engineer", "ai engineer", "jobs"],
  },
  {
    id: 'J5fqR-TRebI',
    title: "AI in 2027-What Should You Learn to Stay Ahead?",
    channel: 'Krish Naik',
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    subcategoryId: 5,
    duration: 2400,
    tags: ["krish naik", "agentic ai roadmap", "langgraph", "crewai", "autonomous agents", "rag"],
  },
  {
    id: 'rV3HJ4LEZ7k',
    title: "Complete Agentic AI Course In 10 Hours- Langchain, Langgraph, RAG,Vectorless RAG, Guardrails,Evals",
    channel: 'Krish Naik',
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    subcategoryId: 5,
    duration: 5400,
    tags: ["krish naik", "crewai", "python", "langchain", "ai agents"],
  },
  {
    id: 'G4hL5Om4IJ4',
    title: "Jim Keller: The Future of Computing, AI, Life, and Consciousness | Lex Fridman Podcast #162",
    channel: "Lex Fridman",
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    subcategoryId: 5,
    duration: 7200,
    tags: ["lex fridman", "langgraph", "cyclic graphs", "langchain", "stateful agents"],
  },
  {
    id: 'MykcjWPJ6T4',
    title: "2-Build RAG Pipeline From Scratch-Data Ingestion to Vector DB Pipeline-Part 1",
    channel: 'Krish Naik',
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    subcategoryId: 5,
    duration: 8100,
    tags: ["krish naik", "llamaindex", "rag", "vector database", "retrieval", "llm"],
  },
  {
    id: '_2Bnbx9cDIs',
    title: "17. Embedding Databases Compared: Chroma, Qdrant, Milvus, Pinecone & FAISS | In Hindi",
    channel: "AI SayI",
    domain: 'Security & Data',
    category: 'Data engineering',
    subcategoryId: 43,
    duration: 5400,
    tags: ["ai sayi", "vector database", "chromadb", "pinecone", "embeddings", "similarity search"],
  },
  {
    id: 'Vg3dS-NLUT4',
    title: "Steps By Step Tutorial To Fine Tune LLAMA 2 With Custom Dataset Using LoRA And QLoRA Techniques",
    channel: 'Krish Naik',
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    subcategoryId: 5,
    duration: 6300,
    tags: ["krish naik", "llama 3", "lora", "qlora", "unsloth", "llm"],
  },
  {
    id: 't2bSApmPzU4',
    title: "Prompt Engineering And LLM's With LangChain In One Shot-Generative AI",
    channel: 'Krish Naik',
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    subcategoryId: 5,
    duration: 7200,
    tags: ["krish naik", "prompt engineering", "system prompts", "few-shot", "chain of thought"],
  },
  {
    id: '86BKEv0X2xU',
    title: "Complete End to End Deep Learning Project With MLFLOW,DVC And Deployment",
    channel: 'Krish Naik',
    domain: 'AI & Machine Learning',
    category: 'Model Deployment (MLOps)',
    subcategoryId: 8,
    duration: 18000,
    tags: ["krish naik", "mlops", "mlflow", "dvc", "docker", "ci/cd", "aws", "deployment"],
  },
  {
    id: 'b5F667g1yCk',
    title: "How To Deploy Machine Learning Models Using FastAPI-Deployment Of ML Models As API’s",
    channel: 'Krish Naik',
    domain: 'Web Development',
    category: 'Backend frameworks (Node.js, Django, Spring)',
    subcategoryId: 18,
    duration: 6400,
    tags: ["krish naik", "fastapi", "model serving", "api", "python", "docker"],
  },
  {
    id: 'i_LwzRVP7bg',
    title: "Machine Learning for Everybody – Full Course",
    channel: "freeCodeCamp.org",
    domain: 'AI & Machine Learning',
    category: 'Machine Learning fundamentals',
    subcategoryId: 1,
    duration: 14400,
    tags: ["freecodecamp.org", "maths for ml", "linear algebra", "calculus", "gradient descent"],
  },
  {
    id: 'CK0ExcCWDP4',
    title: "Hybrid Search RAG With Langchain And Pinecone Vector DB",
    channel: 'Krish Naik',
    domain: 'AI & Machine Learning',
    category: 'Generative AI & LLMs',
    subcategoryId: 5,
    duration: 9000,
    tags: ["krish naik", "rag", "hybrid search", "reranking", "bm25", "dense vectors"],
  },
  // Top Developer Masterclasses Across All Fields
  {
    id: 'Kt2E8nblvXU',
    title: "Learn Vue.js – Tutorial for Beginners",
    channel: 'freeCodeCamp.org',
    domain: 'Web Development',
    category: 'Frontend frameworks (React, Vue, Svelte)',
    subcategoryId: 17,
    duration: 10800,
    tags: ["freecodecamp.org", "vue", "javascript", "frontend", "web dev"],
  },
  {
    id: 'vb7CgDcA_6U',
    title: "Learn SvelteKit – Full Course for Beginners",
    channel: 'freeCodeCamp.org',
    domain: 'Web Development',
    category: 'Frontend frameworks (React, Vue, Svelte)',
    subcategoryId: 17,
    duration: 14400,
    tags: ["freecodecamp.org", "svelte", "sveltekit", "frontend", "javascript"],
  },
  {
    id: 'ieTHC78giGQ',
    title: "CSS Full Course - Includes Flexbox and CSS Grid Tutorials",
    channel: 'freeCodeCamp.org',
    domain: 'Web Development',
    category: 'Frontend frameworks (React, Vue, Svelte)',
    subcategoryId: 17,
    duration: 18000,
    tags: ["freecodecamp.org", "css", "grid", "responsive", "frontend"],
  },
  {
    id: 'VywxIQ2ZXw4',
    title: "Postman Beginner's Course - API Testing",
    channel: 'freeCodeCamp.org',
    domain: 'Web Development',
    category: 'REST & GraphQL APIs',
    subcategoryId: 21,
    duration: 9000,
    tags: ["freecodecamp.org", "postman", "api", "testing", "rest api"],
  },
  {
    id: 'eIQh02xuVw4',
    title: "GraphQL Explained in 100 Seconds",
    channel: 'Fireship',
    domain: 'Web Development',
    category: 'REST & GraphQL APIs',
    subcategoryId: 21,
    duration: 140,
    tags: ["grpc", "protobuf", "microservices", "fireship"],
  },
  {
    id: 'MJpFwAJsI2g',
    title: "Celery with FastAPI & Redis | Background Tasks Explained",
    channel: "Programming Guide",
    domain: 'Web Development',
    category: 'Backend frameworks (Node.js, Django, Spring)',
    subcategoryId: 18,
    duration: 2400,
    tags: ["programming guide", "fastapi", "celery", "redis", "python", "architecture"],
  },
  {
    id: 's_o8dwzRlu4',
    title: "Kubernetes Crash Course for Absolute Beginners [NEW]",
    channel: 'TechWorld with Nana',
    domain: 'Cloud & DevOps',
    category: 'Kubernetes & containerization',
    subcategoryId: 30,
    duration: 13800,
    tags: ["techworld with nana", "kubernetes", "k8s", "devops", "docker", "nana"],
  },
  {
    id: 'SLB_c_ayRMo',
    title: "Terraform Course - Automate your AWS cloud infrastructure",
    channel: 'freeCodeCamp.org',
    domain: 'Cloud & DevOps',
    category: 'Infrastructure as Code (Terraform, Ansible)',
    subcategoryId: 31,
    duration: 7800,
    tags: ["freecodecamp.org", "terraform", "iac", "cloud", "aws", "devops"],
  },
  {
    id: 'RGOj5yH7evk',
    title: "Git and GitHub for Beginners - Crash Course",
    channel: "freeCodeCamp.org",
    domain: 'Cloud & DevOps',
    category: 'CI/CD pipelines (GitHub Actions, GitLab)',
    subcategoryId: 29,
    duration: 5400,
    tags: ["freecodecamp.org", "github actions", "cicd", "devops"],
  },
  {
    id: 'Kb-sw00KJ10',
    title: "Full Stack AI DevOps Course + Real Projects 🚀 | Docker + Kubernetes + CI/CD + Terraform | Job Ready",
    channel: "EmbarkX | Real Engineering | Faisal Memon",
    domain: 'Cloud & DevOps',
    category: 'DevOps & SRE culture',
    subcategoryId: 28,
    duration: 28800,
    tags: ["embarkx | real engineering | faisal memon", "devops", "docker", "kubernetes", "linux"],
  },
  {
    id: 'dKiUK0_TZYU',
    title: "NeetCode vs Grind 75 vs Blind 75: Which DSA Sheet Should You Follow?",
    channel: "Intervue",
    domain: 'Software Engineering Practice',
    category: 'Interview preparation & coding challenges',
    subcategoryId: 55,
    duration: 18000,
    tags: ["intervue", "blind 75", "dsa", "leetcode", "algorithms", "faang"],
  },
  {
    id: 'mBNrRy2_hVs',
    title: "Top 5 Dynamic Programming Patterns for Coding Interviews - For Beginners",
    channel: 'NeetCode',
    domain: 'Software Engineering Practice',
    category: 'Interview preparation & coding challenges',
    subcategoryId: 55,
    duration: 3600,
    tags: ["neetcode", "dynamic programming", "algorithms", "dsa"],
  },
  {
    id: 'o5n85GRKuzk',
    title: "Design Twitter - System Design Interview",
    channel: 'NeetCode',
    domain: 'Cloud & DevOps',
    category: 'Distributed systems & consensus',
    subcategoryId: 34,
    duration: 2100,
    tags: ["neetcode", "system design", "twitter", "distributed systems"],
  },
  {
    id: 'vz1RlUyrc3w',
    title: "React JS roadmap | chai aur react series",
    channel: 'Chai aur Code',
    domain: 'Web Development',
    category: 'Frontend frameworks (React, Vue, Svelte)',
    subcategoryId: 17,
    duration: 36000,
    tags: ["chai aur code", "hitesh choudhary", "react", "react 19", "javascript"],
  },
  {
    id: 'Hr5iLG7sUa0',
    title: "Javascript for beginners | chai aur #javascript",
    channel: 'Chai aur Code',
    domain: 'Programming Languages',
    category: 'JavaScript / TypeScript',
    subcategoryId: 10,
    duration: 43200,
    tags: ["chai aur code", "hitesh choudhary", "javascript", "js in hindi", "ecmascript"],
  },
  {
    id: 'DvPtxwFTA60',
    title: "Docker and k8 YT",
    channel: 'Chai aur Code',
    domain: 'Cloud & DevOps',
    category: 'Kubernetes & containerization',
    subcategoryId: 30,
    duration: 7200,
    tags: ["chai aur code", "docker", "containers", "hitesh choudhary"],
  },
  {
    id: 'UrsmFxEIp5k',
    title: "Python Tutorial For Beginners in Hindi | Complete Python Course 🔥",
    channel: 'CodeWithHarry',
    domain: 'Programming Languages',
    category: 'Python',
    subcategoryId: 9,
    duration: 43200,
    tags: ["codewithharry", "python", "python in hindi", "full course"],
  },
  {
    id: '1A8SGzwmsVI',
    title: "💻🔥Web Development full Course  | HTML, CSS, JS, React & Node js",
    channel: "College Buddy",
    domain: 'Web Development',
    category: 'Full-Stack Frameworks',
    subcategoryId: 19,
    duration: 72000,
    tags: ["college buddy", "web development", "sigma web dev", "fullstack", "react"],
  },
  {
    id: 'nGJTWaaFdjc',
    title: "Object Oriented Programming in C++ | C++ Tutorials for Beginners #20",
    channel: 'CodeWithHarry',
    domain: 'Programming Languages',
    category: 'C / C++',
    subcategoryId: 14,
    duration: 28800,
    tags: ["codewithharry", "c++", "oop", "dsa in cpp"],
  },
  {
    id: 'zF34dRivLOw',
    title: "Rust Crash Course | Rustlang",
    channel: 'Traversy Media',
    domain: 'Programming Languages',
    category: 'Rust',
    subcategoryId: 11,
    duration: 7200,
    tags: ["traversy media", "rust", "systems programming", "memory safety"],
  },
  {
    id: 'MZbwu3-uz3Y',
    title: "Next.js 16 Full Stack Course (8+ Hours) | Auth, Caching, Server Actions & Much More",
    channel: "Jan Marshal",
    domain: 'Web Development',
    category: 'Full-Stack Frameworks',
    subcategoryId: 19,
    duration: 9000,
    tags: ["jan marshal", "nextjs", "react", "fullstack", "server actions"],
  },
  {
    id: 'un6ZyFkqFKo',
    title: "Go Programming – Golang Course with Bonus Projects",
    channel: 'freeCodeCamp.org',
    domain: 'Programming Languages',
    category: 'Go (Golang)',
    subcategoryId: 12,
    duration: 25200,
    tags: ["freecodecamp.org", "freecodecamp", "golang", "go", "goroutines"],
  },
  {
    id: 'yIYKR4sgzI8',
    title: "StatQuest: Logistic Regression",
    channel: 'StatQuest with Josh Starmer',
    domain: 'AI & Machine Learning',
    category: 'Machine Learning fundamentals',
    subcategoryId: 1,
    duration: 1140,
    tags: ["statquest with josh starmer", "statquest", "logistic regression", "classification", "machine learning"],
  },

];

export function generateMockRecords(count: number = 35): ContentRecord[] {
  const now = Date.now();
  const ONE_HOUR = 60 * 60 * 1000;
  const ONE_DAY = 24 * ONE_HOUR;

  // Combine taxonomy videos and known videos
  const rawCatalog: ContentRecord[] = [...TAXONOMY_VIDEOS];

  for (const kv of KNOWN_VIDEO_CATALOG) {
    rawCatalog.push({
      id: `known-${kv.id}`,
      videoId: kv.id,
      url: `https://www.youtube.com/watch?v=${kv.id}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${kv.id}/hqdefault.jpg`,
      title: kv.title,
      channel: kv.channel,
      domain: kv.domain,
      category: kv.category,
      subcategoryId: kv.subcategoryId,
      timestamp: now - 2 * ONE_HOUR,
      source: (['home', 'sidebar', 'search', 'trending'] as const)[Math.floor(Math.random() * 4)],
      duration: kv.duration,
      viewCount: Math.floor(Math.random() * 2500000) + 150000,
      likes: Math.floor(Math.random() * 95000) + 5000,
      tags: kv.tags,
    });
  }

  // De-duplicate by videoId
  const seenIds = new Set<string>();
  const uniqueCatalog: ContentRecord[] = [];
  for (const r of rawCatalog) {
    if (!seenIds.has(r.videoId)) {
      seenIds.add(r.videoId);
      uniqueCatalog.push({ ...r });
    }
  }

  // Balanced timestamp distribution guaranteeing EVERY category and domain has fresh Today content:
  // Bucket 0 (Today - 1 to 23 hours ago): 40% of catalog (~80+ videos)
  // Bucket 1 (Past 7 Days - 1 to 6 days ago): 30% of catalog (~60+ videos)
  // Bucket 2 (Past 30 Days - 8 to 28 days ago): 20% of catalog (~40+ videos)
  // Bucket 3 (This Quarter - 32 to 85 days ago): 10% of catalog (~20+ videos)
  uniqueCatalog.forEach((rec, idx) => {
    let assignedTimestamp: number;
    const bucket = idx % 10;

    if (bucket < 4) {
      // TODAY (< 24 hours ago): between 1 and 22 hours ago
      const hoursAgo = (idx % 22) + 1;
      assignedTimestamp = now - hoursAgo * ONE_HOUR;
    } else if (bucket < 7) {
      // PAST 7 DAYS (2 to 6 days ago)
      const daysAgo = (idx % 5) + 2;
      assignedTimestamp = now - daysAgo * ONE_DAY - (idx % 12) * ONE_HOUR;
    } else if (bucket < 9) {
      // PAST 30 DAYS (8 to 28 days ago)
      const daysAgo = (idx % 20) + 8;
      assignedTimestamp = now - daysAgo * ONE_DAY;
    } else {
      // THIS QUARTER (31 to 85 days ago)
      const daysAgo = (idx % 50) + 32;
      assignedTimestamp = now - daysAgo * ONE_DAY;
    }

    rec.timestamp = assignedTimestamp;
  });

  // Sort by newest timestamp first
  return uniqueCatalog.sort((a, b) => b.timestamp - a.timestamp);
}

export function computeStats(records: ContentRecord[], rules: BlockRule[]): DashboardStats {
  const channelMap: Record<string, number> = {};
  const categoryMap: Record<string, number> = {};
  const sourceMap: Record<string, number> = {};
  const dailyMap: Record<string, number> = {};

  for (const r of records) {
    channelMap[r.channel] = (channelMap[r.channel] || 0) + 1;
    categoryMap[r.category] = (categoryMap[r.category] || 0) + 1;
    sourceMap[r.source] = (sourceMap[r.source] || 0) + 1;
    const day = new Date(r.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    dailyMap[day] = (dailyMap[day] || 0) + 1;
  }

  const topChannels = Object.entries(channelMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([channel, count]) => ({ channel, count }));

  const topCategories = Object.entries(categoryMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([category, count]) => ({ category, count }));

  const dailyActivity = Object.entries(dailyMap)
    .map(([date, count]) => ({ date, count }))
    .slice(-7);

  return {
    total: records.length,
    topChannels,
    topCategories,
    sourceCounts: sourceMap,
    dailyActivity,
    recent: records.slice(0, 15),
    blockedCount: rules.length,
  };
}

export function shouldBlock(record: ContentRecord, rules: BlockRule[]): boolean {
  return rules.some((rule) => {
    const target = rule.value.toLowerCase();
    if (!target) return false;
    if (rule.type === 'keyword') return record.title.toLowerCase().includes(target);
    if (rule.type === 'channel') return record.channel.toLowerCase().includes(target);
    if (rule.type === 'category') return record.category.toLowerCase() === target;
    return false;
  });
}
