# Token-meter integration provenance

Guardian integrates the user-provided [`pianphatikul-pho/token-meter`](https://github.com/pianphatikul-pho/token-meter) source at commit `4a21f28f74092f3113a5e2d0a01fa38565db823c` (version 2.0.0).

The upstream `tokenmeter.py` and `examples/local_test_server.py` files are copied here unchanged. `worker.py` is Guardian's narrow local bridge; it calls the upstream `start_run`, `ask`, `TokenMeter`, and budget APIs. The fixture server is upstream code and binds only to `127.0.0.1`.

The checked-out upstream revision contains no `LICENSE` or `COPYING` file. This integration retains the repository URL and pinned commit so the project owner can confirm the intended distribution terms.

For the local Guardian fixture check only, the worker uses the upstream planned `qwen3-30b-a3b` profile and the stand-in model server. Its usage numbers are fabricated by that server. No local model or external provider is called by the fixture pipeline.
