import { createRoot } from 'react-dom/client';
import App, { reloadOnce } from './App';
import './styles.css';

// 옛 배포의 파일을 못 찾으면 새 배포로 다시 불러온다 (Vite 권장 방식)
window.addEventListener('vite:preloadError', (e) => { if (reloadOnce()) e.preventDefault(); });

createRoot(document.getElementById('root')!).render(<App />);
