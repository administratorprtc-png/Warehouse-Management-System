export function PrintecLogo({ className = 'w-12 h-12' }: { className?: string }) {
  return (
    <div
      className={`flex items-center justify-center rounded-2xl bg-primary-600 text-white shadow-md ${className}`}
    >
      <span className="material-symbols-rounded text-3xl">qr_code_scanner</span>
    </div>
  )
}
