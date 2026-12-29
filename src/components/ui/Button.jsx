const styles = {
  primary: "bg-brand text-on-brand shadow-[0_1px_0_var(--brand-strong)] hover:bg-brand-strong",
  secondary: "border border-line-strong bg-surface text-ink hover:bg-sunken",
  ghost: "text-ink-soft hover:bg-sunken",
  danger: "bg-danger text-white hover:opacity-90",
};

/** Button look, reusable on <Link> so "button-looking links" match real buttons. */
export function buttonClass(variant = "primary", className = "") {
  return `inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 ${styles[variant]} ${className}`;
}

export function Button({
  variant = "primary",
  loading = false,
  className = "",
  children,
  disabled,
  ...props
}) {
  return (
    <button {...props} disabled={disabled || loading} className={buttonClass(variant, className)}>
      {loading && (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      {children}
    </button>
  );
}
