"""Start the local browser app for the three experiment sections."""

import argparse
import asyncio

from dsp_lab.web import MAX_UPLOAD_BYTES, make_app


async def serve(port):
    server = make_app().listen(port, address="127.0.0.1", max_body_size=MAX_UPLOAD_BYTES)
    print(f"Open the experiments at http://127.0.0.1:{port}", flush=True)
    try:
        await asyncio.Event().wait()
    finally:
        server.stop()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8000, help="local port (default: 8000)")
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("--port must be between 1 and 65535")
    try:
        asyncio.run(serve(args.port))
    except KeyboardInterrupt:
        pass
    except OSError as error:
        parser.exit(1, f"Could not start the app on port {args.port}. {error}\n")


if __name__ == "__main__":
    main()
