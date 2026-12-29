import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initNotiflix } from './utils/notify';
import { ErrorBoundary } from './components/ErrorBoundary';

initNotiflix();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
