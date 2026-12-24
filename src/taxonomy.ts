// Taxonomy: 8 Domains and 57 Software Development Categories
// Based on the comprehensive software development taxonomy

export interface CategoryDomain {
  id: string;
  name: string;
  icon: string;
  color: string;
  accentClass: string;
  badgeClass: string;
  description: string;
}

export interface SubCategory {
  id: number;
  slug: string;
  name: string;
  domainId: string;
  domainName: string;
  description: string;
  keywords: string[];
  affinityCategoryIds: number[];
}

export const DOMAINS: CategoryDomain[] = [
  {
    id: 'ai-ml',
    name: 'AI & Machine Learning',
    icon: '🤖',
    color: 'purple',
    accentClass: 'from-purple-500 to-indigo-500',
    badgeClass: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
    description: 'Foundations, architectures, generative models, and production MLOps',
  },
  {
    id: 'languages',
    name: 'Programming Languages',
    icon: '💻',
    color: 'blue',
    accentClass: 'from-blue-500 to-cyan-500',
    badgeClass: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
    description: 'Modern systems, web, and scripting languages and runtimes',
  },
  {
    id: 'web-dev',
    name: 'Web Development',
    icon: '🌐',
    color: 'cyan',
    accentClass: 'from-cyan-500 to-teal-500',
    badgeClass: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20',
    description: 'Frontend, backend, API design, PWAs, performance, and accessibility',
  },
  {
    id: 'mobile-dev',
    name: 'Mobile Development',
    icon: '📱',
    color: 'pink',
    accentClass: 'from-pink-500 to-rose-500',
    badgeClass: 'bg-pink-500/10 text-pink-400 border-pink-500/20',
    description: 'Cross-platform and native Android/iOS mobile engineering',
  },
  {
    id: 'cloud-devops',
    name: 'Cloud & DevOps',
    icon: '☁️',
    color: 'sky',
    accentClass: 'from-sky-500 to-blue-600',
    badgeClass: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
    description: 'Cloud infrastructure, containers, CI/CD, IaC, and distributed systems',
  },
  {
    id: 'security-data',
    name: 'Security & Data',
    icon: '🔐',
    color: 'emerald',
    accentClass: 'from-emerald-500 to-teal-600',
    badgeClass: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    description: 'Cybersecurity, blockchain, smart contracts, data pipelines, and analytics',
  },
  {
    id: 'emerging-tech',
    name: 'Emerging Tech',
    icon: '🎯',
    color: 'amber',
    accentClass: 'from-amber-500 to-orange-500',
    badgeClass: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
    description: 'Quantum computing, edge IoT, 5G, spatial AR/VR, and autonomous systems',
  },
  {
    id: 'ux-practice',
    name: 'UX & Practice',
    icon: '🎨',
    color: 'rose',
    accentClass: 'from-rose-500 to-pink-600',
    badgeClass: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
    description: 'Design systems, low-code, agile methodologies, and open-source workflows',
  },
];

export const SUBCATEGORIES: SubCategory[] = [
  // 🤖 AI & Machine Learning (1–8)
  {
    id: 1,
    slug: 'ml-fundamentals',
    name: 'Machine Learning fundamentals',
    domainId: 'ai-ml',
    domainName: 'AI & Machine Learning',
    description: 'Core supervised and unsupervised learning algorithms, regression, trees, gradient descent, and evaluation metrics.',
    keywords: ['machine learning', 'scikit-learn', 'linear regression', 'clustering', 'random forest', 'gradient descent'],
    affinityCategoryIds: [2, 9, 7, 45, 8],
  },
  {
    id: 2,
    slug: 'deep-learning',
    name: 'Deep Learning (CNN, RNN, Transformers)',
    domainId: 'ai-ml',
    domainName: 'AI & Machine Learning',
    description: 'Neural network architectures, convolution, sequence modeling, attention mechanisms, and foundational transformers.',
    keywords: ['deep learning', 'pytorch', 'tensorflow', 'transformers', 'cnn', 'rnn', 'attention'],
    affinityCategoryIds: [1, 3, 4, 5, 9, 8],
  },
  {
    id: 3,
    slug: 'nlp',
    name: 'Natural Language Processing (NLP)',
    domainId: 'ai-ml',
    domainName: 'AI & Machine Learning',
    description: 'Text representation, tokenization, embeddings, sentiment analysis, translation, and BERT/RoBERTa architectures.',
    keywords: ['nlp', 'tokenization', 'huggingface', 'bert', 'text embeddings', 'langchain'],
    affinityCategoryIds: [2, 5, 9, 7],
  },
  {
    id: 4,
    slug: 'computer-vision',
    name: 'Computer Vision',
    domainId: 'ai-ml',
    domainName: 'AI & Machine Learning',
    description: 'Object detection, image segmentation, OpenCV, YOLO, diffusion vision backbones, and spatial video processing.',
    keywords: ['computer vision', 'opencv', 'yolo', 'image segmentation', 'diffusion', 'object detection'],
    affinityCategoryIds: [2, 1, 9, 28, 51],
  },
  {
    id: 5,
    slug: 'generative-ai-llms',
    name: 'Generative AI & LLMs',
    domainId: 'ai-ml',
    domainName: 'AI & Machine Learning',
    description: 'Large language models, prompt engineering, RAG pipelines, fine-tuning, autonomous agentic workflows, and synthetic media.',
    keywords: ['llm', 'generative ai', 'gpt', 'rag', 'langchain', 'llama', 'prompt engineering', 'agents'],
    affinityCategoryIds: [2, 3, 8, 9, 7],
  },
  {
    id: 6,
    slug: 'reinforcement-learning',
    name: 'Reinforcement Learning',
    domainId: 'ai-ml',
    domainName: 'AI & Machine Learning',
    description: 'Q-learning, policy gradients, RLHF (from human feedback), multi-agent simulations, and robotic control.',
    keywords: ['reinforcement learning', 'rlhf', 'q-learning', 'policy gradient', 'gymnasium'],
    affinityCategoryIds: [1, 2, 5, 9],
  },
  {
    id: 7,
    slug: 'recommender-systems',
    name: 'Recommender Systems',
    domainId: 'ai-ml',
    domainName: 'AI & Machine Learning',
    description: 'Collaborative filtering, matrix factorization, content-based embeddings, candidate generation, two-tower models, and ranking.',
    keywords: ['recommender systems', 'collaborative filtering', 'embeddings', 'ranking', 'two-tower model', 'similarity'],
    affinityCategoryIds: [1, 5, 9, 45, 43],
  },
  {
    id: 8,
    slug: 'model-deployment-mlops',
    name: 'Model Deployment (MLOps)',
    domainId: 'ai-ml',
    domainName: 'AI & Machine Learning',
    description: 'Serving ML models in production, Triton, ONNX, vLLM, model registries, drift monitoring, and scalable inference pipelines.',
    keywords: ['mlops', 'model serving', 'triton', 'vllm', 'onnx', 'docker', 'kubeflow'],
    affinityCategoryIds: [1, 2, 5, 30, 29, 32],
  },

  // 💻 Programming Languages (9–16)
  {
    id: 9,
    slug: 'python',
    name: 'Python',
    domainId: 'languages',
    domainName: 'Programming Languages',
    description: 'Python language features, typing, async programming, data structures, profiling, and extensive library ecosystem.',
    keywords: ['python', 'asyncio', 'pandas', 'fastapi', 'numpy', 'pytest', 'poetry'],
    affinityCategoryIds: [1, 2, 5, 7, 18, 43],
  },
  {
    id: 10,
    slug: 'javascript-typescript',
    name: 'JavaScript / TypeScript',
    domainId: 'languages',
    domainName: 'Programming Languages',
    description: 'Modern ESNext, TypeScript type system, generics, utility types, Node.js/Bun runtimes, and functional patterns.',
    keywords: ['typescript', 'javascript', 'generics', 'node.js', 'bun', 'ecmascript'],
    affinityCategoryIds: [17, 18, 24, 21, 19],
  },
  {
    id: 11,
    slug: 'go',
    name: 'Go',
    domainId: 'languages',
    domainName: 'Programming Languages',
    description: 'Golang concurrency with goroutines, channels, interfaces, microservices, CLI tooling, and high-throughput servers.',
    keywords: ['golang', 'goroutines', 'channels', 'microservices', 'kubernetes', 'grpc'],
    affinityCategoryIds: [30, 36, 37, 29, 18],
  },
  {
    id: 12,
    slug: 'rust',
    name: 'Rust',
    domainId: 'languages',
    domainName: 'Programming Languages',
    description: 'Ownership, borrowing, lifetimes, memory safety without garbage collection, async Tokio, and WebAssembly compilation.',
    keywords: ['rust', 'ownership', 'tokio', 'webassembly', 'memory safety', 'cargo'],
    affinityCategoryIds: [22, 37, 15, 47, 40],
  },
  {
    id: 13,
    slug: 'kotlin',
    name: 'Kotlin',
    domainId: 'languages',
    domainName: 'Programming Languages',
    description: 'Idiomatic Kotlin, coroutines, Flow, null-safety, multiplatform (KMP), and server-side backend frameworks.',
    keywords: ['kotlin', 'coroutines', 'kmp', 'android', 'ktor', 'flow'],
    affinityCategoryIds: [26, 14, 18, 25],
  },
  {
    id: 14,
    slug: 'java',
    name: 'Java',
    domainId: 'languages',
    domainName: 'Programming Languages',
    description: 'Modern Java (17+ / 21+), virtual threads (Project Loom), JVM internals, Spring Boot, and enterprise enterprise architectures.',
    keywords: ['java', 'spring boot', 'jvm', 'virtual threads', 'loom', 'maven'],
    affinityCategoryIds: [18, 13, 36, 44, 37],
  },
  {
    id: 15,
    slug: 'c-cpp',
    name: 'C/C++',
    domainId: 'languages',
    domainName: 'Programming Languages',
    description: 'Low-level memory management, pointers, RAII, modern C++20/C++23 features, compilers, and hardware acceleration.',
    keywords: ['c++', 'c', 'pointers', 'memory management', 'compilers', 'raii', 'embedded'],
    affinityCategoryIds: [12, 47, 49, 37],
  },
  {
    id: 16,
    slug: 'swift',
    name: 'Swift',
    domainId: 'languages',
    domainName: 'Programming Languages',
    description: 'Swift language syntax, protocols, structured concurrency (async/await, actors), and Apple platform ergonomics.',
    keywords: ['swift', 'swiftui', 'async/await', 'actors', 'protocols', 'ios'],
    affinityCategoryIds: [27, 28, 25],
  },

  // 🌐 Web Development (17–23)
  {
    id: 17,
    slug: 'frontend-frameworks',
    name: 'Frontend frameworks (React, Vue, Svelte)',
    domainId: 'web-dev',
    domainName: 'Web Development',
    description: 'Component-driven user interfaces, React 19, Server Components, Vue 3 Composition API, Svelte 5 runes, and state stores.',
    keywords: ['react', 'vue', 'svelte', 'next.js', 'state management', 'tailwind', 'components'],
    affinityCategoryIds: [10, 24, 21, 22, 53],
  },
  {
    id: 18,
    slug: 'backend-frameworks',
    name: 'Backend frameworks (Node.js, Django, Spring)',
    domainId: 'web-dev',
    domainName: 'Web Development',
    description: 'RESTful and RPC servers, Express, NestJS, Django, FastAPI, Spring Boot, routing, middleware, and ORMs.',
    keywords: ['backend', 'fastapi', 'django', 'express', 'nestjs', 'spring boot', 'orm'],
    affinityCategoryIds: [9, 10, 21, 36, 43],
  },
  {
    id: 19,
    slug: 'pwa',
    name: 'Progressive Web Apps (PWAs)',
    domainId: 'web-dev',
    domainName: 'Web Development',
    description: 'Service workers, offline caching, web app manifests, background sync, and installable web desktop/mobile experiences.',
    keywords: ['pwa', 'service workers', 'offline storage', 'web manifest', 'caching'],
    affinityCategoryIds: [17, 22, 24, 10],
  },
  {
    id: 20,
    slug: 'web3-decentralized',
    name: 'Web 3.0 / Decentralized web',
    domainId: 'web-dev',
    domainName: 'Web Development',
    description: 'Decentralized applications (dApps), ethers.js, wagmi, IPFS, peer-to-peer networks, and decentralized identity.',
    keywords: ['web3', 'dapp', 'ipfs', 'wagmi', 'ethers.js', 'decentralized'],
    affinityCategoryIds: [40, 41, 42, 17, 10],
  },
  {
    id: 21,
    slug: 'graphql-api-design',
    name: 'GraphQL & API design',
    domainId: 'web-dev',
    domainName: 'Web Development',
    description: 'API architecture, GraphQL schemas, resolvers, Apollo, gRPC protocol buffers, OpenAPI/Swagger specifications, and webhooks.',
    keywords: ['graphql', 'api design', 'grpc', 'openapi', 'rest', 'resolvers', 'apollo'],
    affinityCategoryIds: [18, 17, 36, 10],
  },
  {
    id: 22,
    slug: 'web-performance',
    name: 'Web performance optimization',
    domainId: 'web-dev',
    domainName: 'Web Development',
    description: 'Core Web Vitals (LCP, INP, CLS), code-splitting, tree-shaking, lazy-loading, browser caching, and rendering profiling.',
    keywords: ['web performance', 'core web vitals', 'lighthouse', 'bundling', 'caching', 'profiling'],
    affinityCategoryIds: [17, 23, 12, 19],
  },
  {
    id: 23,
    slug: 'accessibility-a11y',
    name: 'Accessibility (a11y)',
    domainId: 'web-dev',
    domainName: 'Web Development',
    description: 'WCAG compliance, ARIA attributes, semantic HTML, keyboard navigation, screen reader testing, and inclusive design.',
    keywords: ['a11y', 'accessibility', 'wcag', 'aria', 'screen reader', 'semantic html'],
    affinityCategoryIds: [17, 22, 53],
  },

  // 📱 Mobile Development (24–28)
  {
    id: 24,
    slug: 'react-native',
    name: 'React Native',
    domainId: 'mobile-dev',
    domainName: 'Mobile Development',
    description: 'Cross-platform mobile apps with Expo, new architecture (Fabric/TurboModules), React Native Web, and mobile state.',
    keywords: ['react native', 'expo', 'mobile app', 'fabric', 'cross-platform', 'ios', 'android'],
    affinityCategoryIds: [17, 10, 25, 26, 27],
  },
  {
    id: 25,
    slug: 'flutter',
    name: 'Flutter',
    domainId: 'mobile-dev',
    domainName: 'Mobile Development',
    description: 'Dart language, Flutter widget tree, custom painters, Riverpod/Bloc state management, and unified multiplatform builds.',
    keywords: ['flutter', 'dart', 'widgets', 'cross-platform', 'riverpod', 'bloc'],
    affinityCategoryIds: [24, 26, 27],
  },
  {
    id: 26,
    slug: 'native-android',
    name: 'Native Android (Kotlin)',
    domainId: 'mobile-dev',
    domainName: 'Mobile Development',
    description: 'Jetpack Compose declarative UI, Android architecture components, Material 3, Room, and Gradle build configurations.',
    keywords: ['android', 'jetpack compose', 'kotlin', 'room', 'material design', 'gradle'],
    affinityCategoryIds: [13, 24, 25, 27],
  },
  {
    id: 27,
    slug: 'native-ios',
    name: 'Native iOS (Swift)',
    domainId: 'mobile-dev',
    domainName: 'Mobile Development',
    description: 'SwiftUI declarative interfaces, UIKit interop, Combine, SwiftData, CoreData, Xcode Instruments, and App Store distribution.',
    keywords: ['ios', 'swiftui', 'swift', 'xcode', 'swiftdata', 'apple'],
    affinityCategoryIds: [16, 24, 25, 26, 28],
  },
  {
    id: 28,
    slug: 'mobile-ar-vr',
    name: 'Mobile AR/VR apps',
    domainId: 'mobile-dev',
    domainName: 'Mobile Development',
    description: 'ARKit, ARCore, spatial tracking, photogrammetry, realityKit, and handheld augmented reality interactive experiences.',
    keywords: ['augmented reality', 'arkit', 'arcore', 'spatial computing', 'realitykit', 'virtual reality'],
    affinityCategoryIds: [4, 27, 26, 51],
  },

  // ☁️ Cloud & DevOps (29–38)
  {
    id: 29,
    slug: 'cloud-platforms',
    name: 'Cloud platforms (AWS, Azure, GCP)',
    domainId: 'cloud-devops',
    domainName: 'Cloud & DevOps',
    description: 'Public cloud architecture, IAM roles, VPC networking, compute (EC2/GCE), storage (S3/Cloud Storage), and cost governance.',
    keywords: ['aws', 'azure', 'gcp', 'cloud architecture', 'iam', 's3', 'vpc'],
    affinityCategoryIds: [30, 31, 32, 33, 35, 36],
  },
  {
    id: 30,
    slug: 'kubernetes-containers',
    name: 'Kubernetes & containerization',
    domainId: 'cloud-devops',
    domainName: 'Cloud & DevOps',
    description: 'Docker container packaging, Kubernetes pods, deployments, services, Helm charts, ingress controllers, and cluster operations.',
    keywords: ['kubernetes', 'docker', 'containers', 'k8s', 'helm', 'pods', 'orchestration'],
    affinityCategoryIds: [29, 32, 33, 36, 11],
  },
  {
    id: 31,
    slug: 'serverless-computing',
    name: 'Serverless computing',
    domainId: 'cloud-devops',
    domainName: 'Cloud & DevOps',
    description: 'Event-driven functions (AWS Lambda, Cloudflare Workers), edge runtime execution, cold starts, and serverless databases.',
    keywords: ['serverless', 'aws lambda', 'cloudflare workers', 'edge functions', 'faas'],
    affinityCategoryIds: [29, 18, 36, 47],
  },
  {
    id: 32,
    slug: 'cicd-pipelines',
    name: 'CI/CD pipelines',
    domainId: 'cloud-devops',
    domainName: 'Cloud & DevOps',
    description: 'GitHub Actions, GitLab CI, automated test runs, Docker image builds, artifact publishing, and zero-downtime deployment strategies.',
    keywords: ['ci/cd', 'github actions', 'gitlab ci', 'continuous integration', 'deployment', 'automation'],
    affinityCategoryIds: [30, 33, 34, 29, 57],
  },
  {
    id: 33,
    slug: 'infrastructure-as-code',
    name: 'Infrastructure as Code (IaC)',
    domainId: 'cloud-devops',
    domainName: 'Cloud & DevOps',
    description: 'Terraform, OpenTofu, Pulumi, AWS CDK, state management, drift detection, and modular cloud provisioning.',
    keywords: ['iac', 'terraform', 'opentofu', 'pulumi', 'cloudformation', 'cdk'],
    affinityCategoryIds: [29, 30, 32, 34],
  },
  {
    id: 34,
    slug: 'devsecops',
    name: 'DevSecOps',
    domainId: 'cloud-devops',
    domainName: 'Cloud & DevOps',
    description: 'Automated vulnerability scanning (SAST/DAST), dependency audits (Snyk, Dependabot), container image scanning, and secret detection.',
    keywords: ['devsecops', 'sast', 'dast', 'vulnerability scanning', 'snyk', 'security pipelines'],
    affinityCategoryIds: [32, 39, 30, 33],
  },
  {
    id: 35,
    slug: 'finops-greenops',
    name: 'FinOps & GreenOps',
    domainId: 'cloud-devops',
    domainName: 'Cloud & DevOps',
    description: 'Cloud cost optimization, reserved instances, Spot management, carbon footprint measurement, and workload efficiency.',
    keywords: ['finops', 'cloud cost', 'greenops', 'efficiency', 'cost optimization', 'sustainability'],
    affinityCategoryIds: [29, 30, 36],
  },
  {
    id: 36,
    slug: 'microservices-architecture',
    name: 'Microservices architecture',
    domainId: 'cloud-devops',
    domainName: 'Cloud & DevOps',
    description: 'Domain-Driven Design (DDD), service meshes (Istio), API gateways, saga patterns, event brokers (Kafka, RabbitMQ), and decomposition.',
    keywords: ['microservices', 'kafka', 'event-driven', 'api gateway', 'service mesh', 'domain-driven design'],
    affinityCategoryIds: [30, 37, 21, 29, 18],
  },
  {
    id: 37,
    slug: 'distributed-computing',
    name: 'Distributed computing',
    domainId: 'cloud-devops',
    domainName: 'Cloud & DevOps',
    description: 'CAP theorem, consensus algorithms (Raft, Paxos), distributed consensus, sharding, replication, and fault tolerance.',
    keywords: ['distributed systems', 'raft', 'consensus', 'cap theorem', 'sharding', 'fault tolerance'],
    affinityCategoryIds: [36, 11, 12, 44, 40],
  },
  {
    id: 38,
    slug: 'xops-aiops-secops',
    name: 'XOps (AIOps, SecOps)',
    domainId: 'cloud-devops',
    domainName: 'Cloud & DevOps',
    description: 'AI-assisted telemetry, log anomaly detection, automated incident triage, OpenTelemetry, Grafana, and modern observability.',
    keywords: ['aiops', 'secops', 'opentelemetry', 'grafana', 'prometheus', 'observability', 'telemetry'],
    affinityCategoryIds: [34, 8, 30, 36],
  },

  // 🔐 Security & Data (39–45)
  {
    id: 39,
    slug: 'cybersecurity-fundamentals',
    name: 'Cybersecurity fundamentals',
    domainId: 'security-data',
    domainName: 'Security & Data',
    description: 'OWASP Top 10, penetration testing, cryptography, TLS/SSL, authentication protocols (OAuth2, OIDC, Passkeys), and threat modeling.',
    keywords: ['cybersecurity', 'owasp', 'penetration testing', 'cryptography', 'oauth2', 'encryption'],
    affinityCategoryIds: [34, 40, 41, 52],
  },
  {
    id: 40,
    slug: 'blockchain-development',
    name: 'Blockchain development',
    domainId: 'security-data',
    domainName: 'Security & Data',
    description: 'Distributed ledger technology, Ethereum, Solana, zero-knowledge proofs (zk-SNARKs), consensus models, and node operations.',
    keywords: ['blockchain', 'ethereum', 'solana', 'zk-snarks', 'web3', 'ledger'],
    affinityCategoryIds: [41, 42, 20, 39, 37],
  },
  {
    id: 41,
    slug: 'smart-contracts',
    name: 'Smart contracts',
    domainId: 'security-data',
    domainName: 'Security & Data',
    description: 'Solidity, Rust for Solana, Hardhat, Foundry, reentrancy audits, gas optimization, and decentralized finance (DeFi) protocols.',
    keywords: ['smart contracts', 'solidity', 'foundry', 'hardhat', 'defi', 'auditing'],
    affinityCategoryIds: [40, 42, 20, 12, 39],
  },
  {
    id: 42,
    slug: 'nfts-digital-ownership',
    name: 'NFTs & digital ownership',
    domainId: 'security-data',
    domainName: 'Security & Data',
    description: 'ERC-721/1155 token standards, on-chain metadata, royalty mechanisms, dynamic NFTs, and decentralized provenance.',
    keywords: ['nft', 'erc721', 'digital ownership', 'metadata', 'tokens'],
    affinityCategoryIds: [40, 41, 20],
  },
  {
    id: 43,
    slug: 'data-engineering',
    name: 'Data engineering',
    domainId: 'security-data',
    domainName: 'Security & Data',
    description: 'ETL/ELT pipelines, dbt, Apache Airflow, Snowflake, Databricks, PostgreSQL, data lakehouses, and dimensional modeling.',
    keywords: ['data engineering', 'etl', 'airflow', 'dbt', 'snowflake', 'sql', 'lakehouse'],
    affinityCategoryIds: [44, 45, 9, 18, 7],
  },
  {
    id: 44,
    slug: 'big-data',
    name: 'Big data (Spark, Hadoop)',
    domainId: 'security-data',
    domainName: 'Security & Data',
    description: 'Distributed data processing, Apache Spark, PySpark, streaming analytics (Flink, Kafka Streams), and petabyte storage.',
    keywords: ['big data', 'apache spark', 'pyspark', 'hadoop', 'streaming', 'flink'],
    affinityCategoryIds: [43, 45, 37, 14, 9],
  },
  {
    id: 45,
    slug: 'predictive-analytics',
    name: 'Predictive analytics',
    domainId: 'security-data',
    domainName: 'Security & Data',
    description: 'Statistical modeling, time-series forecasting (Prophet, ARIMA), feature engineering, churn analysis, and business intelligence.',
    keywords: ['predictive analytics', 'forecasting', 'time series', 'statistics', 'business intelligence'],
    affinityCategoryIds: [1, 7, 43, 9],
  },

  // 🎯 Emerging Tech (46–52)
  {
    id: 46,
    slug: 'quantum-computing',
    name: 'Quantum computing',
    domainId: 'emerging-tech',
    domainName: 'Emerging Tech',
    description: 'Qubits, quantum superposition, entanglement, Qiskit, quantum algorithms (Shor, Grover), and quantum annealing.',
    keywords: ['quantum computing', 'qiskit', 'qubits', 'quantum algorithms', 'superposition'],
    affinityCategoryIds: [1, 37, 15],
  },
  {
    id: 47,
    slug: 'edge-computing',
    name: 'Edge computing',
    domainId: 'emerging-tech',
    domainName: 'Emerging Tech',
    description: 'Edge nodes, low-latency computing, micro-data centers, WebAssembly at the edge, and distributed sensor pre-processing.',
    keywords: ['edge computing', 'low latency', 'wasm', 'iot', 'edge ai'],
    affinityCategoryIds: [49, 48, 12, 31, 8],
  },
  {
    id: 48,
    slug: '5g-realtime-applications',
    name: '5G & real-time applications',
    domainId: 'emerging-tech',
    domainName: 'Emerging Tech',
    description: 'Ultra-reliable low latency communications (URLLC), WebRTC streaming, network slicing, and real-time multiplayer backends.',
    keywords: ['5g', 'webrtc', 'urllc', 'network slicing', 'multiplayer networking', 'low latency'],
    affinityCategoryIds: [47, 49, 37, 28],
  },
  {
    id: 49,
    slug: 'iot-development',
    name: 'IoT development',
    domainId: 'emerging-tech',
    domainName: 'Emerging Tech',
    description: 'Microcontroller programming (ESP32, Raspberry Pi, Arduino), MQTT protocols, hardware sensors, and smart device firmware.',
    keywords: ['iot', 'esp32', 'arduino', 'mqtt', 'embedded', 'hardware', 'raspberry pi'],
    affinityCategoryIds: [47, 48, 15, 12],
  },
  {
    id: 50,
    slug: 'internet-of-behavior',
    name: 'Internet of Behavior (IoB)',
    domainId: 'emerging-tech',
    domainName: 'Emerging Tech',
    description: 'Behavioral analytics, telemetry-driven personalization, ethics in user tracking, ergonomics, and predictive behavioral models.',
    keywords: ['iob', 'behavioral analytics', 'user telemetry', 'ethics', 'personalization'],
    affinityCategoryIds: [7, 45, 53],
  },
  {
    id: 51,
    slug: 'ar-vr-enterprise',
    name: 'AR/VR enterprise applications',
    domainId: 'emerging-tech',
    domainName: 'Emerging Tech',
    description: 'Industrial digital twins, virtual training simulations, WebXR, Apple Vision Pro spatial visionOS, and Unity/Unreal integration.',
    keywords: ['enterprise vr', 'digital twins', 'webxr', 'visionos', 'unity', 'unreal engine'],
    affinityCategoryIds: [28, 4, 53],
  },
  {
    id: 52,
    slug: 'digital-immune-systems',
    name: 'Digital immune systems',
    domainId: 'emerging-tech',
    domainName: 'Emerging Tech',
    description: 'Self-healing systems, chaos engineering (Chaos Monkey), automated remediation, resilience testing, and autonomous recovery.',
    keywords: ['digital immune system', 'chaos engineering', 'self-healing', 'resilience', 'site reliability'],
    affinityCategoryIds: [34, 38, 30, 39],
  },

  // 🎨 UX & Practice (53–57)
  {
    id: 53,
    slug: 'ux-ui-design',
    name: 'UX/UI design',
    domainId: 'ux-practice',
    domainName: 'UX & Practice',
    description: 'Figma component systems, user research, wireframing, design tokens, responsive typography, and interaction micro-animations.',
    keywords: ['ux design', 'ui design', 'figma', 'design systems', 'wireframing', 'micro-interactions'],
    affinityCategoryIds: [17, 23, 54],
  },
  {
    id: 54,
    slug: 'low-code-no-code',
    name: 'Low-code / No-code platforms',
    domainId: 'ux-practice',
    domainName: 'UX & Practice',
    description: 'Visual builders, Retool, Webflow, Bubble, Zapier automation, citizen developer integrations, and enterprise internal tools.',
    keywords: ['low code', 'no code', 'retool', 'webflow', 'automation', 'zapier'],
    affinityCategoryIds: [53, 17, 18],
  },
  {
    id: 55,
    slug: 'agile-scrum',
    name: 'Agile & Scrum',
    domainId: 'ux-practice',
    domainName: 'UX & Practice',
    description: 'Sprint planning, Kanban boards, story point estimation, retrospective rituals, velocity tracking, and cross-functional leadership.',
    keywords: ['agile', 'scrum', 'kanban', 'sprint planning', 'jira', 'retrospective'],
    affinityCategoryIds: [56, 57],
  },
  {
    id: 56,
    slug: 'remote-collaboration-tools',
    name: 'Remote collaboration tools',
    domainId: 'ux-practice',
    domainName: 'UX & Practice',
    description: 'Asynchronous communication, documentation tools (Notion, Linear), pair programming platforms, and distributed engineering culture.',
    keywords: ['remote work', 'linear', 'notion', 'async', 'pair programming', 'collaboration'],
    affinityCategoryIds: [55, 57],
  },
  {
    id: 57,
    slug: 'open-source-contribution',
    name: 'Open-source contribution',
    domainId: 'ux-practice',
    domainName: 'UX & Practice',
    description: 'Git workflows, PR etiquette, open-source licensing (MIT, Apache, GPL), community governance, and maintaining OSS libraries.',
    keywords: ['open source', 'git', 'github', 'pull request', 'licensing', 'community'],
    affinityCategoryIds: [32, 55, 56, 10, 9],
  },
];

// Helper functions for taxonomy
export function getDomainById(id: string): CategoryDomain | undefined {
  return DOMAINS.find((d) => d.id === id);
}

export function getCategoryById(id: number): SubCategory | undefined {
  return SUBCATEGORIES.find((c) => c.id === id);
}

export function getCategoryByName(name: string): SubCategory | undefined {
  const lower = name.toLowerCase();
  return SUBCATEGORIES.find(
    (c) => c.name.toLowerCase() === lower || c.slug.toLowerCase() === lower
  );
}

export function getCategoriesByDomain(domainId: string): SubCategory[] {
  return SUBCATEGORIES.filter((c) => c.domainId === domainId);
}

export function getAffinityCategories(categoryId: number): SubCategory[] {
  const cat = getCategoryById(categoryId);
  if (!cat) return [];
  return cat.affinityCategoryIds
    .map((id) => getCategoryById(id))
    .filter((c): c is SubCategory => c !== undefined);
}

export function searchTaxonomy(query: string): SubCategory[] {
  if (!query.trim()) return SUBCATEGORIES;
  const q = query.toLowerCase();
  return SUBCATEGORIES.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.domainName.toLowerCase().includes(q) ||
      c.description.toLowerCase().includes(q) ||
      c.keywords.some((k) => k.toLowerCase().includes(q))
  );
}

/**
 * Resolves a domain slug (e.g. 'ai-ml', 'cloud-devops') OR display name
 * (e.g. 'AI & Machine Learning', 'Software Engineering Practice') to the canonical domain name.
 */
export function resolveDomainName(domainIdOrName?: string): string | undefined {
  if (!domainIdOrName) return undefined;
  const clean = domainIdOrName.trim();
  if (!clean || clean.toLowerCase() === 'all') return undefined;
  const lower = clean.toLowerCase();
  const byIdOrName = DOMAINS.find(
    (d) => d.id.toLowerCase() === lower || d.name.toLowerCase() === lower
  );
  if (byIdOrName) return byIdOrName.name;
  // Legacy alias support across historical roadmaps/flashcards
  if (lower.includes('software engineering') || lower.includes('interview') || lower.includes('dsa')) {
    return 'UX & Practice';
  }
  if (lower.includes('sql') || lower.includes('database') || lower.includes('security') || lower.includes('data')) {
    return 'Security & Data';
  }
  return clean;
}

const TAXONOMY_HINT_BOOSTS: Array<{ pattern: RegExp; subcategoryId: number; boost: number }> = [
  { pattern: /\b(claude code|cursor|windsurf|agentic|langchain|langgraph|rag|llm|gpt|gemini|open\s*ai|anthropic|ollama|prompt engineering|mcp server|ai agent)\b/i, subcategoryId: 5, boost: 14 },
  { pattern: /\b(neural network|transformer|attention|backprop|pytorch|tensorflow|deep learning|micrograd|makemore)\b/i, subcategoryId: 2, boost: 13 },
  { pattern: /\b(machine learning|scikit|regression|classification|statistics|statquest|gradient descent|random forest)\b/i, subcategoryId: 1, boost: 12 },
  { pattern: /\b(nlp|bert|tokenizer|hugging\s?face|word vectors)\b/i, subcategoryId: 3, boost: 12 },
  { pattern: /\b(opencv|computer vision|yolo|object detection)\b/i, subcategoryId: 4, boost: 12 },
  { pattern: /\b(mlops|mlflow|dvc|vllm|model serving|model deployment)\b/i, subcategoryId: 8, boost: 12 },
  { pattern: /\b(kubernetes|k8s|docker|helm|argocd|container)\b/i, subcategoryId: 30, boost: 13 },
  { pattern: /\b(terraform|opentofu|pulumi|infrastructure as code|iac)\b/i, subcategoryId: 33, boost: 13 },
  { pattern: /\b(github actions|gitlab ci|ci\/cd|jenkins|continuous delivery|gitops|harness)\b/i, subcategoryId: 32, boost: 12 },
  { pattern: /\b(aws|azure|gcp|google cloud|cloud practitioner|solutions architect)\b/i, subcategoryId: 29, boost: 12 },
  { pattern: /\b(system design|distributed|kafka|microservices|sharding|load balancer|caching|url shortener|design twitter|cqrs)\b/i, subcategoryId: 37, boost: 12 },
  { pattern: /\b(react\.?js|next\.?js|vue|svelte|tailwind|html|css|frontend)\b/i, subcategoryId: 17, boost: 12 },
  { pattern: /\b(node\.?js|express|fastapi|django|spring boot|nestjs|backend)\b/i, subcategoryId: 18, boost: 12 },
  { pattern: /\b(graphql|rest\s*api|grpc|postman|swagger|openapi)\b/i, subcategoryId: 21, boost: 12 },
  { pattern: /\b(postgres|postgresql|mysql|sql|mongodb|redis|vector db|pinecone|data engineering|pyspark|airflow|dbt|etl|power\s*bi|tableau|business\s*intelligence|data\s*analytics|data\s*analyst|business\s*analytics|mis\s*analyst|excel|spreadsheet|power\s*query|snowflake|bigquery)\b/i, subcategoryId: 43, boost: 16 },
  { pattern: /\b(cybersecurity|security|sso|oauth|jwt|hashing|encryption|ethical hacking|pentest)\b/i, subcategoryId: 39, boost: 12 },
  { pattern: /\b(python|cs50.*python)\b/i, subcategoryId: 9, boost: 10 },
  { pattern: /\b(javascript|typescript|ecmascript|async\s+await)\b/i, subcategoryId: 10, boost: 10 },
  { pattern: /\b(golang|go\s+programming|goroutine)\b/i, subcategoryId: 11, boost: 11 },
  { pattern: /\b(rust|rustlang|cargo|borrow checker)\b/i, subcategoryId: 12, boost: 11 },
  { pattern: /\b(c\+\+|cpp|c programming)\b/i, subcategoryId: 15, boost: 11 },
  { pattern: /\b(java\b|jvm|jdk)\b/i, subcategoryId: 14, boost: 10 },
  { pattern: /\b(react native|expo)\b/i, subcategoryId: 24, boost: 12 },
  { pattern: /\b(flutter|dart)\b/i, subcategoryId: 25, boost: 12 },
  { pattern: /\b(jetpack compose|android studio|kotlin)\b/i, subcategoryId: 26, boost: 11 },
  { pattern: /\b(swiftui|swift|ios)\b/i, subcategoryId: 27, boost: 11 },
  { pattern: /\b(dsa|data structures|algorithms|leetcode|blind 75|dynamic programming|big o|sliding window|sorting)\b/i, subcategoryId: 9, boost: 9 },
  { pattern: /\b(figma|ui\/ux|design system)\b/i, subcategoryId: 53, boost: 12 },
  { pattern: /\b(git|github|open source|clean code|refactor)\b/i, subcategoryId: 57, boost: 10 },
];

export const CHANNEL_DOMAIN_PRIORS: Array<{
  pattern: RegExp;
  domainId: string;
  domainName: string;
  subcategoryId: number;
}> = [
  { pattern: /krish\s*naik|karpathy|sam\s*witteveen|cole\s*medin|dave\s*ebbelaar|deeplearning|statquest|3blue1brown|two\s*minute\s*papers|yannic|ai\s*explained|sentdex|nicholas\s*renotte|codebasics|prompt\s*engineering|umar\s*jamil|welch\s*labs|machine\s*learning\s*street|dwarkesh|lex\s*fridman|stanford|mit\s*opencourseware|alexander\s*amini|serrano|arxiv\s*insights|codeemporium|henry\s*ai|discover\s*ai|bycloud|ai\s*coffee|canziani|deepmind|langchain|ai\s*engineer|assemblyai|ai\s*jason|kamradt|llamaindex|hugging\s*face|weights\s*&\s*biases|anthropic|openai|shaw\s*talebi|mervin\s*praison|campusx|aladdin\s*persson|daniel\s*bourke|mlops/i, domainId: 'ai-ml', domainName: 'AI & Machine Learning', subcategoryId: 5 },
  { pattern: /piyush\s*garg|bytebytego|hussein\s*nasser|hnasr|techworld|nana|networkchuck|jeff\s*geerling|stephane\s*maarek|continuous\s*delivery|dave\s*farley|gkcs|gaurav\s*sen|ibm\s*technology|jordan\s*has\s*no\s*life|arpit\s*bhayani|kleppmann|tech\s*dummies|codekarle|infoq|goto|christian\s*lempa|coding\s*tech|cloudflare|google\s*cloud|system\s*design\s*fight/i, domainId: 'cloud-devops', domainName: 'Cloud & DevOps', subcategoryId: 30 },
  { pattern: /primeagen|primetime|theprimetimeagen|ddd\s*europe|neetcode|take\s*u\s*forward|striver|kunal\s*kushwaha|abdul\s*bari|errichto|williamfiset|ndc\s*conferences|cs50/i, domainId: 'ux-practice', domainName: 'UX & Practice', subcategoryId: 57 },
  { pattern: /kevin\s*powell|web\s*dev\s*simplified|t3\.gg|theo|traversy|net\s*ninja|javascript\s*mastery|designcourse|codevolution|lama\s*dev|developedbyed|ania\s*kubow|florin\s*pop|academind|fireship|hitesh\s*choudhary/i, domainId: 'web-dev', domainName: 'Web Development', subcategoryId: 17 },
  { pattern: /chai\s*aur\s*code|codewithharry|freecodecamp|programming\s*with\s*mosh|bro\s*code|apna\s*college|telusko|coding\s*train|low\s*level|tsoding|casey\s*muratori|molly\s*rocket|jonathan\s*blow|the\s*cherno|cppcon|no\s*boilerplate|jon\s*gjengset|lets\s*get\s*rusty|mcoding|arjancodes|corey\s*schafer|dreams\s*of\s*code|anthonygg|ben\s*eater/i, domainId: 'languages', domainName: 'Programming Languages', subcategoryId: 10 },
  { pattern: /computerphile|simplilearn|alex\s*the\s*analyst|luke\s*barousse|guy\s*in\s*a\s*cube|cmu\s*database|seattle\s*data|confluent|planetscale|liveoverflow/i, domainId: 'security-data', domainName: 'Security & Data', subcategoryId: 43 },
];

function escapeRegexLiteral(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesKeywordBoundary(text: string, kw: string): boolean {
  if (!text || !kw) return false;
  const rx = new RegExp(`(?:^|[^a-z0-9])${escapeRegexLiteral(kw.toLowerCase())}(?:$|[^a-z0-9])`, 'i');
  return rx.test(text);
}

export function resolveChannelDomainPrior(
  channel = ''
): { subcategoryId: number; categoryName: string; domainId: string; domainName: string } | null {
  if (!channel) return null;
  for (const prior of CHANNEL_DOMAIN_PRIORS) {
    if (prior.pattern.test(channel)) {
      const sub = getCategoryById(prior.subcategoryId) || SUBCATEGORIES[0];
      return {
        subcategoryId: sub.id,
        categoryName: sub.name,
        domainId: prior.domainId,
        domainName: prior.domainName,
      };
    }
  }
  return null;
}

const NON_DEV_EXCLUSION_PATTERNS: RegExp[] = [
  /\b(us\s+government|world\s+history|american\s+history|european\s+history|civics|constitution|supreme\s+court|congress|presidential\s+election|senate|federalism|colonialism)\b/i,
  /\b(biology|anatomy|physiology|organic\s+chemistry|botany|zoology|ecology|astronomy|mythology|theology|philosophy\s+#\d+|psychology\s+#\d+|sociology|literature)\b/i,
  /\b(crashcourse|crash\s+course)\s+(us\s+government|government|politics|history|biology|chemistry|physics|astronomy|economics|philosophy|sociology|psychology|literature|theater|film|geography|ecology|anatomy)/i,
  /\b(lets\s+catch\s+up|let'?s\s+catch\s+up|live\s+streaming|i\s+am\s+game\s+dev|we\s+make\s+unreal\s+game|chill\s+stream|gaming\s+stream|q\s*&\s*a\s+stream)\b/i,
];

const DEV_ALLOWLIST_RE =
  /\b(ai|ml|llm|gpt|claude|gemini|open\s*ai|langchain|langgraph|rag|agent|agentic|neural|transformer|deep\s*learning|machine\s*learning|computer\s*science|programming|software|developer|coding|code|algorithm|data\s*structure|leetcode|dsa|python|javascript|typescript|rust|golang|java|c\+\+|kotlin|swift(?:ui|\s+programming|\s+ios|\s+tutorial|\s+language)|julia(?:lang|\s+programming|\s+tutorial|\s+language)|react|next\.?js|vue|svelte|node\.?js|fastapi|django|spring|html|css|tailwind|api|graphql|grpc|docker|kubernetes|k8s|terraform|devops|sre|ci\/cd|github|git|linux|cloud|aws|azure|gcp|database|sql|postgres|mysql|mongodb|redis|kafka|spark|power\s*bi|tableau|data\s*analytics|business\s*analytics|mis\s*analyst|excel|cybersecurity|cryptography|oauth|jwt|sso|system\s*design|distributed|microservice|backend|frontend|fullstack|full-stack|mobile|flutter|react\s*native|ios|android|webassembly|wasm|figma|ui\/ux|open\s*source|terminal|cli|bash|vim|neovim|harness|testing|qa|compiler|operating\s*system)\b/i;

const STRICT_NON_DEV_EXCLUSIONS: RegExp[] = [
  /\b(scam|scammed|scammer|fraud|ponzi|parcel\s*fraud|crypto\s*scam|job\s*scam|fake\s*course|exposed|exposing|scam\s*explained|jewelry\s*thief|gta\s*\d+|heist|true\s*crime|holiday\s*fireplace|music\s*videos?|monthly\s*catch[\s-]?up|catch[\s-]?up\s+with|welcome\s+to\s+anthropic|our\s+new\s+podcast|what\s+did\s+you\s+ship|what\s+happened\s+to\s+coding|brutal\s+truth|nobody\s+tells\s+you|stocks?\s+and\s+bonds?|day\s+in\s+(?:the\s+)?life|desk\s+setup|room\s+tour|house\s+tour|unboxing|giveaway|salary\s+reveal|ctc\s+reveal|package\s+reveal|honest\s+truth|why\s+i\s+(?:left|quit)|storytime|morning\s+routine|highest\s+paying\s+skills|high\s+income\s+skills|make\s+money\s+online|passive\s+income|become\s+rich|zero\s+to\s+(?:hero|crore|millionaire)|coding\s+is\s+dead|don'?t\s+learn\s+(?:coding|to\s+code)|vlog|gaming\s+stream)\b/i,
];

const STRICT_CONCRETE_CODE_SIGNAL_RE =
  /\b(code|script|api|python|javascript|typescript|rust|golang|java\b|c\+\+|kotlin|swift(?:ui|\s+programming|\s+ios|\s+tutorial|\s+language)|julia(?:lang|\s+programming|\s+tutorial|\s+language)|ruby|react|next\.?js|vue|svelte|node\.?js|fastapi|django|spring\s*boot|spring|graphql|grpc|docker|kubernetes|k8s|terraform|linux|sql|postgres|postgresql|mysql|mongodb|redis|kafka|spark|pytorch|tensorflow|langchain|langgraph|llm|rag|embedding|embeddings|vector\s*db|typesense|diffusers|oauth|jwt|xss|sqli|csrf|solidity|smart\s*contract|compiler|operating\s*system|algorithm|data\s*structures?|leetcode|stl|dsa|system\s*design|distributed\s*systems?|microservice|webassembly|wasm|jetpack\s*compose|flutter|react\s*native|ci\/cd|neural|transformer|implementation|tutorial|crash\s*course|full\s*course|source\s*code|database|production\s*traffic|pull\s*request|git|github|harness|benchmark|exploit|vulnerability|page\s*cache|linear\s*discriminant|claude\s*code|mcp|ai\s*agent|agentic)\b/i;

const FINANCE_MACRO_NOISE_RE =
  /\b(stocks?\s+and\s+bonds?|bond\s*duration|safest\s+investment|trading\s+strategy|call\s+option|black[\s-]?scholes|sharpe\b|backtest(?:ing)?|stock\s*market|bond\s*yield|federal\s*reserve|interest\s*rates?|inflation\s+in\s+20\d\d|recession|macroeconomics?|crypto\s*price|portfolio\s+optimization|mutual\s*funds?)\b/i;

const FINANCE_CODE_ALLOW_RE =
  /\b(pandas|numpy|matplotlib|scikit|scipy|jupyter|notebook|sql|api|pipeline|etl)\b/i;

const GENERIC_ROADMAP_FLUFF_RE =
  /\b(roadmap|tier\s*list|truth\s+about|reality\s+check|advice\s+for|big\s+mistakes|should\s+you\s+learn|which\s+(?:language|framework)|future\s+of|jobs?\s+in\s+202\d|how\s+to\s+become\s+a\s+software\s+developer)\b/i;

/**
 * Returns true if the video belongs in DevTube's developer-focused curated feeds.
 * Restricts general-ed channels (e.g. CrashCourse) strictly to Computer Science & AI topics,
 * and enforces concrete coding/engineering signals without blind-trusting channels when strictTechOnly is active.
 */
export function isDeveloperContent(
  title: string,
  channel = '',
  tags: string[] = [],
  description = '',
  strictTechOnly = false
): boolean {
  const titleText = (title || '').trim();
  if (!titleText) return false;
  const combined = `${titleText} ${description}`.toLowerCase();
  const chanLower = (channel || '').toLowerCase();

  // CrashCourse uploads many non-CS series (US Government, History, Biology, Economics).
  // Strictly allow only Computer Science / AI / Engineering CrashCourse episodes.
  if (chanLower.includes('crashcourse') || chanLower.includes('crash course')) {
    return /\b(computer\s*science|artificial\s*intelligence|\bai\b|programming|machine\s*learning|neural|algorithm|software|operating\s*system|natural\s*language|computer\s*vision|cybersecurity|data\s*structures)\b/i.test(
      `${titleText} ${tags.join(' ')}`
    );
  }

  const hasNonDevTopic = NON_DEV_EXCLUSION_PATTERNS.some((rx) => rx.test(combined));
  if (hasNonDevTopic && !DEV_ALLOWLIST_RE.test(titleText)) {
    return false;
  }

  if (strictTechOnly) {
    if (FINANCE_MACRO_NOISE_RE.test(titleText) && !FINANCE_CODE_ALLOW_RE.test(titleText)) {
      return false;
    }
    if (STRICT_NON_DEV_EXCLUSIONS.some((rx) => rx.test(titleText))) {
      const hasExplicitCodeSignal = /\b(code|script|api|python|node\.?js|react|sql|xss|sqli|csrf|oauth|jwt|smart\s*contract|solidity|tutorial|build|implementation)\b/i.test(titleText);
      if (!hasExplicitCodeSignal || /\b(gta\s*\d+|jewelry\s*thief|parcel\s*fraud|scam\s*explained|holiday\s*fireplace|music\s*videos?|monthly\s*catch[\s-]?up|what\s+did\s+you\s+ship|our\s+new\s+podcast)\b/i.test(titleText)) {
        return false;
      }
    }
    if (GENERIC_ROADMAP_FLUFF_RE.test(titleText) && !STRICT_CONCRETE_CODE_SIGNAL_RE.test(titleText)) {
      return false;
    }
    const haystack = `${titleText} ${tags.join(' ')}`;
    return STRICT_CONCRETE_CODE_SIGNAL_RE.test(haystack);
  }

  // If channel is a known developer creator prior, trust it unless excluded above
  if (resolveChannelDomainPrior(channel)) {
    return true;
  }

  // For unknown channels, require at least one developer-domain signal in title/description/tags
  const full = `${combined} ${tags.join(' ')}`;
  return DEV_ALLOWLIST_RE.test(full);
}

const CONFIDENCE_THRESHOLD = 9;

/**
 * Weighted taxonomy classifier using title (3.0x), description (1.5x), tags (1.2x),
 * and channel domain priors, with a confidence threshold to prevent noisy sub-tag drift.
 */
export function inferTaxonomyMatch(
  title: string,
  channel = '',
  tags: string[] = [],
  description = ''
): { subcategoryId: number; categoryName: string; domainId: string; domainName: string; confidence: number } {
  const titleText = (title || '').toLowerCase();
  const descText = (description || '').toLowerCase();
  const tagsText = tags.join(' ').toLowerCase();
  const channelPrior = resolveChannelDomainPrior(channel);

  const scores = new Map<number, number>();
  let titleMatchedAny = false;

  const addScore = (subId: number, delta: number) => {
    scores.set(subId, (scores.get(subId) || 0) + delta);
  };

  for (const rule of TAXONOMY_HINT_BOOSTS) {
    if (rule.pattern.test(titleText)) {
      addScore(rule.subcategoryId, rule.boost * 1.5);
      titleMatchedAny = true;
    } else if (descText && rule.pattern.test(descText)) {
      addScore(rule.subcategoryId, rule.boost * 0.8);
    } else if (tagsText && rule.pattern.test(tagsText)) {
      addScore(rule.subcategoryId, rule.boost * 0.6);
    }
  }

  for (const sub of SUBCATEGORIES) {
    let pts = 0;
    for (const kw of sub.keywords) {
      const k = kw.toLowerCase();
      if (matchesKeywordBoundary(titleText, k)) {
        pts += k.includes(' ') ? 9 : 6;
        titleMatchedAny = true;
      } else if (descText && matchesKeywordBoundary(descText, k)) {
        pts += k.includes(' ') ? 4.5 : 3;
      } else if (tagsText && matchesKeywordBoundary(tagsText, k)) {
        pts += k.includes(' ') ? 3.5 : 2;
      }
    }
    if (pts > 0) addScore(sub.id, pts);
  }

  // Apply channel domain prior weighting
  if (channelPrior) {
    addScore(channelPrior.subcategoryId, 5);
    for (const [subId, sc] of scores.entries()) {
      const sub = getCategoryById(subId);
      if (sub && sub.domainId === channelPrior.domainId) {
        scores.set(subId, sc + 2.5);
      }
    }
  }

  let bestId = channelPrior?.subcategoryId || 57;
  let bestScore = -1;
  for (const [id, sc] of scores.entries()) {
    if (sc > bestScore) {
      bestScore = sc;
      bestId = id;
    }
  }

  // Confidence gate: if no strong title match and below threshold, default to creator's primary domain
  if ((!titleMatchedAny && bestScore < CONFIDENCE_THRESHOLD) || bestScore < 6) {
    if (channelPrior) {
      return {
        ...channelPrior,
        confidence: Math.max(0, Math.round(bestScore)),
      };
    }
    const fallbackSub = getCategoryById(57) || SUBCATEGORIES[0];
    return {
      subcategoryId: fallbackSub.id,
      categoryName: fallbackSub.name,
      domainId: fallbackSub.domainId,
      domainName: fallbackSub.domainName,
      confidence: Math.max(0, Math.round(bestScore)),
    };
  }

  const matched = getCategoryById(bestId) || SUBCATEGORIES[0];
  return {
    subcategoryId: matched.id,
    categoryName: matched.name,
    domainId: matched.domainId,
    domainName: matched.domainName,
    confidence: Math.round(bestScore),
  };
}

