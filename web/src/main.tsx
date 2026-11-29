import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from 'styled-components';
import { createClient, ticketRoot } from './api';
import { setClient } from './api/instance';
import { App } from './App';
import { GlobalStyle } from './theme/GlobalStyle';
import { theme } from './theme/theme';

const root = document.getElementById('root');
if (root === null) {
  throw new Error('the page has no root element');
}

// Initialize one application client at the surface URL the child reported.
// The browser speaks child HTTP, not owner IPC or Skulk core. Preserve the
// ticket path; the origin alone loses the child's access boundary. Stores
// share this instance, including media URLs.
setClient(createClient({ base: ticketRoot(window.location.href) }));

createRoot(root).render(
  <StrictMode>
    <ThemeProvider theme={theme}>
      <GlobalStyle />
      <App />
    </ThemeProvider>
  </StrictMode>,
);
