import { ChevronLeft, ChevronRight } from 'lucide-react';

function buildPageList(current, total) {
    if (total <= 7) {
        return Array.from({ length: total }, (_, idx) => idx + 1);
    }
    const pages = [1];
    if (current > 3) pages.push('ellipsis-start');
    const start = Math.max(2, current - 1);
    const end = Math.min(total - 1, current + 1);
    for (let p = start; p <= end; p++) pages.push(p);
    if (current < total - 2) pages.push('ellipsis-end');
    pages.push(total);
    return pages;
}

export default function TablePagination({ pagination, pageSizeOptions = [5, 10, 20, 50] }) {
    if (!pagination || pagination.totalItems === 0) return null;

    const { page, setPage, pageSize, setPageSize, totalPages, totalItems, startIndex, endIndex } = pagination;
    const pages = buildPageList(page, totalPages);

    return (
        <div className="table-pagination" role="navigation" aria-label="Table pagination">
            <div className="table-pagination-info">
                Showing <strong>{startIndex + 1}</strong>–<strong>{endIndex}</strong> of <strong>{totalItems}</strong>
            </div>

            <div className="table-pagination-controls">
                <label className="table-pagination-size">
                    <span>Rows</span>
                    <select
                        value={pageSize}
                        onChange={(e) => setPageSize(Number(e.target.value))}
                        aria-label="Rows per page"
                    >
                        {pageSizeOptions.map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                        ))}
                    </select>
                </label>

                <div className="table-pagination-pages">
                    <button
                        type="button"
                        className="table-page-btn"
                        disabled={page <= 1}
                        onClick={() => setPage(page - 1)}
                        aria-label="Previous page"
                    >
                        <ChevronLeft size={15} />
                    </button>

                    {pages.map((item) =>
                        typeof item === 'string' ? (
                            <span key={item} className="table-page-ellipsis">…</span>
                        ) : (
                            <button
                                key={item}
                                type="button"
                                className={`table-page-btn ${item === page ? 'active' : ''}`}
                                onClick={() => setPage(item)}
                                aria-current={item === page ? 'page' : undefined}
                            >
                                {item}
                            </button>
                        )
                    )}

                    <button
                        type="button"
                        className="table-page-btn"
                        disabled={page >= totalPages}
                        onClick={() => setPage(page + 1)}
                        aria-label="Next page"
                    >
                        <ChevronRight size={15} />
                    </button>
                </div>
            </div>
        </div>
    );
}
