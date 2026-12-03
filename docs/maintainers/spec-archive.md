# Historical snapshot tag

Before the planning documents are removed, a maintainer should create and push
the annotated tag at the current `main` commit:

```sh
git fetch origin main
git tag -a specs-archive origin/main -m "Archive planning documents"
git push origin specs-archive
```
