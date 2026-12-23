import { FileAudioIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { errorCode, errorData } from '@/lib/api'
import { m } from '@/lib/i18n'
import { apiErrorMessage } from '@/lib/reasons'
import { Button } from '@/ui/button'
import { InlineError } from '@/ui/status-message'
import { DifferentFileError, resumeWithFile } from './upload-manager'

// After a reload in a browser that couldn't keep the picked file (Safari private browsing): pick
// the same file again and the upload continues with the parts that are still missing. One older
// than 7 days (`expired`) starts over with the file picked now.
export function ResumeFilePrompt({
  songId,
  title,
  expired = false,
  onCancel,
}: {
  songId: string
  title: string
  expired?: boolean
  onCancel: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [checking, setChecking] = useState(false)
  const [refused, setRefused] = useState<string | undefined>()
  return (
    <InlineError
      tone="info"
      className="flex-1"
      title={expired ? m['upload.expired']({ title }) : m['upload.choose_again']({ title })}
      description={refused}
      actions={
        <>
          <Button variant="primary" loading={checking} onClick={() => input.current?.click()}>
            <FileAudioIcon aria-hidden />
            {m['upload.choose_file']()}
          </Button>
          <Button variant="quiet" disabled={checking} onClick={onCancel}>
            {m['upload.cancel']()}
          </Button>
          <input
            ref={input}
            type="file"
            hidden
            onChange={async (event) => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (!file) return
              setChecking(true)
              setRefused(undefined)
              try {
                await resumeWithFile(songId, file)
              } catch (error) {
                setRefused(
                  error instanceof DifferentFileError
                    ? m['upload.wrong_file']()
                    : apiErrorMessage(errorCode(error), errorData(error)),
                )
              } finally {
                setChecking(false)
              }
            }}
          />
        </>
      }
    />
  )
}
