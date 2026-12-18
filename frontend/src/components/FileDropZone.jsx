import { useState } from 'react';
import { CheckCircle, Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api/axios';

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const DOC_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const DOC_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf']);

/**
 * Validated file drop zone that enforces file type, extension, and size before uploading.
 */
export default function FileDropZone({ label, current, onChange }) {
    const [file, setFile] = useState(current || null);
    const [uploading, setUploading] = useState(false);

    const isDocument = label === 'doc-file';
    const acceptAttr = isDocument ? '.pdf,.jpg,.jpeg,.png,.webp' : '.jpg,.jpeg,.png,.webp';

    const handleFile = async (f) => {
        if (!f) return;

        const ext = f.name.includes('.') ? `.${f.name.split('.').pop().toLowerCase()}` : '';
        const allowedMimes = isDocument ? DOC_MIME_TYPES : IMAGE_MIME_TYPES;
        const allowedExts = isDocument ? DOC_EXTENSIONS : IMAGE_EXTENSIONS;

        if (!allowedMimes.has(f.type) || !allowedExts.has(ext)) {
            toast.error(
                isDocument
                    ? 'Only PDF, JPG, PNG, or WEBP files are allowed.'
                    : 'Only JPG, PNG, or WEBP image files are allowed.'
            );
            return;
        }

        if (f.size > MAX_FILE_SIZE_BYTES) {
            toast.error('File size must be 5 MB or less.');
            return;
        }

        setUploading(true);
        try {
            const formData = new FormData();
            formData.append('file', f);
            formData.append('kind', isDocument ? 'document' : 'image');

            const res = await api.post('/uploads', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            const uploadedUrl = res.data?.data?.url || f.name;
            setFile(f.name);
            if (onChange) onChange(uploadedUrl);
        } catch (err) {
            toast.error(err?.response?.data?.message || 'File upload failed');
        } finally {
            setUploading(false);
        }
    };

    return (
        <div
            className="file-dropzone"
            onClick={() => !uploading && document.getElementById('fz-' + label)?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
                e.preventDefault();
                if (!uploading) handleFile(e.dataTransfer.files[0]);
            }}
        >
            <input
                id={'fz-' + label}
                type="file"
                accept={acceptAttr}
                style={{ display: 'none' }}
                onChange={(e) => handleFile(e.target.files[0])}
            />
            {file ? (
                <div className="file-dropzone-selected"><CheckCircle size={18} color="#059669" /><span>{file}</span></div>
            ) : (
                <><Upload size={22} /><p>{uploading ? 'Uploading...' : <>Drag &amp; drop a file here or <span>click</span></>}</p></>
            )}
        </div>
    );
}
