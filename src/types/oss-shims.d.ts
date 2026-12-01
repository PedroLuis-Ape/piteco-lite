// Types of a package the Lite does not ship (a shared helper refers to it for its result shape only).
declare module "@lovable.dev/mcp-js" {
  export type ToolHandlerResult = { content: Array<{ type: string; text: string }>; isError?: boolean };
}
