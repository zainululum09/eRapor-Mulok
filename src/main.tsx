import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initNotiflix } from './utils/notify';

initNotiflix();

createRoot(document.getElementById('root')!).render(<App />);
