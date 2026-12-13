-- Aksi audit baru: admin memulihkan akun yang dihapus.
ALTER TABLE public.admin_audit_log
    DROP CONSTRAINT admin_audit_log_action_check,
    ADD CONSTRAINT admin_audit_log_action_check
        CHECK (action IN ('issue_reset_token', 'create_user', 'resend_activation',
                          'dismiss_reset_request', 'update_user', 'delete_user', 'restore_user'));
