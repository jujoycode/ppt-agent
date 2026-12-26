import React, { useContext, useState } from 'react';
import { QueryClient, QueryClientContext, QueryClientProvider } from '@tanstack/react-query';

// Use the application's cache when mounted under a provider. Standalone
// editors get a private cache, including when the host renders on the server.
export function QueryBoundary({ children }) {
  const host = useContext(QueryClientContext);
  const [client] = useState(() => host || new QueryClient());
  return host ? children : <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
