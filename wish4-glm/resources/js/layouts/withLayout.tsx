import type { ReactNode } from 'react';

import AppLayout from './AppLayout';

/** Подключает общую рамку к странице: `Page.layout = withLayout`. */
export default function withLayout(page: ReactNode) {
    return <AppLayout>{page}</AppLayout>;
}
