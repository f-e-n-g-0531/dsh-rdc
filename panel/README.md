# RDC panel source

The RDC diagnostics view is part of `@feng0531/dsh-rdc`. It uses the host Connection RPC and the replay backend in this package; no second plugin is required. The local workflow requires DSH on Windows, connected through the local loopback address, and uses the Windows native picker.

- Edit `client.source.js`; `npm run build` generates the Web artifact `client.js` and verifies its DSH loader registration.
- On Windows, the build compiles `scripts/Picker.cs` to `rdc-file-picker.exe` with the .NET Framework 4.x C# compiler. On other systems the Web artifact still builds, but the picker is not built or available.
- `node --test panel/test/*.test.mjs` runs the panel tests from the package root, without deploying to DSH.
