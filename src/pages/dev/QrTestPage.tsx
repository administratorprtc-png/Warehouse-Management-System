import { QrSvg } from '../../components/QrSvg'

const TEST_PAYLOAD = 'JRY61-MA10.500.NER-WH26102300280084'

export function QrTestPage() {
  return (
    <main
      className="flex h-screen w-screen items-center justify-center overflow-hidden bg-white"
      style={{
        touchAction: 'pan-y',
        overscrollBehavior: 'contain',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
    >
      <QrSvg value={TEST_PAYLOAD} />
    </main>
  )
}
