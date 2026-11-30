module.exports = async () => {
  throw new Error(
    "Build direto bloqueado. Use npm run build, build:portable, build:installer ou build:all.",
  );
};
