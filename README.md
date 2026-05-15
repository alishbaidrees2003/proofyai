# Proofy.AI

Turn Claims Into Proof.

Proofy.AI is an AI-powered proof engine for claim verification, data fetching, proof generation, graph exports, article proof images, marketing intelligence, campaign planning, and dashboard reporting.

## Backend API Keys

Put backend-only API keys in `backend/.env` and restart the backend after changing them.

NewsAPI is configured with:

```env
NEWS_API_KEY=your_news_api_key_here
```

Proofy.AI checks NewsAPI first for claim research, then falls back to GDELT and Google News RSS if NewsAPI is unavailable or returns no useful articles.

Figma article proof templates are optional and stay backend-only:

```env
FIGMA_ACCESS_TOKEN=your_figma_access_token_here
FIGMA_FILE_KEY=your_figma_file_key_here
FIGMA_ARTICLE_TEMPLATE_NODE_ID=your_article_template_node_id_here
```

When those Figma values are present, the backend exports the selected Figma node as a template layer for Article Proof images. If Figma is missing or unavailable, Proofy.AI still generates a PNG using its built-in source proof design.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
