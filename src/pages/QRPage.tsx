import { useNavigate, useParams } from 'react-router-dom'
import { CrispQRCode } from '../components/CrispQRCode'

// Step 1: Hardcoded test payload per spec instructions
const TEST_ITEM = {
  locatorCode: 'LOK-D1-L1',
  itemName: 'JRY61-MA10',
  qty: 500,
  uniqueId: 'NER-WH26102300280084',
  payload: 'JRY61-MA10.500.NER-WH26102300280084',
}

export function QRPage() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()

  const handleBack = () => {
    if (id) {
      navigate(`/lokator/${id}`)
    } else {
      navigate('/')
    }
  }

  return (
    <div
      className="flex min-h-screen flex-col bg-surface-subtle select-none"
      style={{
        touchAction: 'pan-y',
        overscrollBehavior: 'contain',
        WebkitTouchCallout: 'none',
      }}
    >
      {/* Top Header Bar */}
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-white px-4 py-3 shadow-xs">
        <button
          type="button"
          onClick={handleBack}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-white text-ink hover:bg-surface-muted active:scale-95"
          title="Kembali"
        >
          <span className="material-symbols-rounded text-xl">arrow_back</span>
        </button>
        <div>
          <h1 className="text-base font-bold text-ink">Label QR</h1>
          <p className="text-xs text-ink-secondary">
            Lokator: <span className="font-mono font-bold text-primary-700">{TEST_ITEM.locatorCode}</span>
          </p>
        </div>
      </header>

      {/* Main Full-Page QR Card Container */}
      <main className="flex-1 px-4 py-5 flex flex-col items-center justify-between max-w-md mx-auto w-full">
        {/* White Card matching design reference */}
        <div className="w-full rounded-3xl bg-white p-5 shadow-card border border-border flex flex-col justify-between">
          {/* Card Top: Locator and Checkmark badge */}
          <div className="flex items-start justify-between pb-2">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted block">
                LOKATOR
              </span>
              <span className="font-mono text-sm font-bold text-primary-700">
                {TEST_ITEM.locatorCode}
              </span>
            </div>

            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary-600 text-white shadow-xs">
              <span className="material-symbols-rounded text-base font-bold">check</span>
            </div>
          </div>

          {/* Center: Large Vector SVG QR Code (~80% screen width, crispEdges) */}
          <div className="py-2 flex items-center justify-center">
            <div className="w-[82vw] max-w-[320px] aspect-square mx-auto p-2 bg-white rounded-xl flex items-center justify-center">
              <CrispQRCode
                payload={TEST_ITEM.payload}
                className="w-full h-full"
              />
            </div>
          </div>

          {/* Below QR: Item Name & Unique ID */}
          <div className="text-center mt-2">
            <h2 className="text-base font-bold text-ink tracking-tight">
              {TEST_ITEM.itemName}
            </h2>
            <p className="font-mono text-xs text-ink-secondary mt-0.5 tracking-wide">
              {TEST_ITEM.uniqueId}
            </p>
          </div>

          {/* Dotted separator line */}
          <div className="border-t-2 border-dotted border-border my-4" />

          {/* Bottom Card: QTY */}
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-ink-secondary uppercase tracking-wider">
              QTY
            </span>
            <span className="font-mono text-sm font-bold text-ink">
              {TEST_ITEM.qty.toLocaleString('id-ID')} pcs
            </span>
          </div>
        </div>

        {/* Progress indicator */}
        <div className="my-4 text-center">
          <span className="font-bold text-base text-primary-700 tracking-wider">
            1/1
          </span>
        </div>

        {/* Big Bottom Action Button */}
        <div className="w-full">
          <button
            type="button"
            onClick={handleBack}
            className="w-full rounded-2xl bg-primary-600 py-3.5 px-6 text-sm font-bold text-white shadow-sm transition-transform active:scale-95 flex items-center justify-center min-h-[50px]"
          >
            NEXT
          </button>
        </div>
      </main>
    </div>
  )
}
