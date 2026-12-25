import { useState } from 'react';

export function usePagination(items = [], defaultPageSize = 10) {
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(defaultPageSize);

    const list = Array.isArray(items) ? items : [];
    const totalItems = list.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.min(Math.max(1, page), totalPages);
    const startIndex = (safePage - 1) * pageSize;
    const paginatedItems = list.slice(startIndex, startIndex + pageSize);

    const handlePageSizeChange = (nextSize) => {
        setPageSize(Number(nextSize) || defaultPageSize);
        setPage(1);
    };

    return {
        page: safePage,
        setPage,
        pageSize,
        setPageSize: handlePageSizeChange,
        totalPages,
        totalItems,
        startIndex,
        endIndex: Math.min(startIndex + pageSize, totalItems),
        paginatedItems,
    };
}
