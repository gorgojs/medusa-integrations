import { Copy } from "@medusajs/ui"

/** The public link of a feed's file with a button that copies it. */
export const FeedLink = ({ url }: { url: string }) => (
  <div className="flex min-w-0 items-center gap-x-2">
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="txt-compact-small text-ui-fg-interactive break-all hover:underline"
    >
      {url}
    </a>
    <Copy content={url} variant="mini" />
  </div>
)
