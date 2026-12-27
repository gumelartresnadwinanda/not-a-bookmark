import React from 'react';
import ReactDOM from 'react-dom/client';
import '@/styles/global.css';
import { DashboardApp } from './App';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <DashboardApp />
  </React.StrictMode>,
);
