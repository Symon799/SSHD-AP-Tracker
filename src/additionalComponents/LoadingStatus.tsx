import styles from './LoadingStatus.module.css';

export default function LoadingStatus({
    message,
    inline = false,
    error = false,
}: {
    message: string;
    inline?: boolean;
    error?: boolean;
}) {
    return (
        <div className={inline ? styles.inline : styles.screen}>
            <div className={styles.status} role={error ? 'alert' : 'status'}>
                {!error && (
                    <span className={styles.spinner} aria-hidden="true" />
                )}
                <span>{message}</span>
            </div>
        </div>
    );
}
