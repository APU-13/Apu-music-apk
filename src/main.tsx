import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {installNativeFetchBridge} from './utils/nativeBridge';

installNativeFetchBridge();

createRoot(document.getElementById('root')!).render(<App />);
