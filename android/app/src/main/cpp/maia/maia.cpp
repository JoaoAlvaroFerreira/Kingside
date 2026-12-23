// Maia-3 (5M) move prediction, https://github.com/CSSLab/maia3
//
// Copyright (C) 2026 João Álvaro Ferreira. A C++ port of the inference path of maia3/models.py
// and maia3/dataset.py by CSSLab. Licensed under the GNU Affero General Public License v3, see
// LICENSE in this folder.
//
// A separate program, never loaded into the app. Stdin carries the weights written by
// scripts/convert-maia.py, then one request per line:
//   <own elo> <opponent elo>;<legal moves in UCI>;<FEN>;<FEN>...     oldest position first
// Each is answered with one line: <move> <probability> <move> <probability> ...

#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

namespace {

constexpr int SQUARES = 64, HISTORY = 8, PLANES = 12, ELO_DIM = 128;
constexpr int INPUT = PLANES * HISTORY + 2 * ELO_DIM;
constexpr int DIM = 256, HEADS = 8, HEAD_DIM = DIM / HEADS, FF = 512, BLOCKS = 8;
constexpr int GAB_HIDDEN = 64, GAB_GEN = 64;
constexpr float MAX_ELO = 5000.f;
const std::string PIECES = "pnbrqk", PROMOTIONS = "qrbn";

using Vec = std::vector<float>;

float halfToFloat(uint16_t h) {
  const float sign = h & 0x8000 ? -1.f : 1.f;
  const int exponent = (h >> 10) & 31;
  const int mantissa = h & 1023;
  return exponent ? sign * std::ldexp(float(mantissa + 1024), exponent - 25)
                  : sign * std::ldexp(float(mantissa), -24);
}

bool read(Vec& out, size_t count) {
  std::vector<uint16_t> half(count);
  if (std::fread(half.data(), sizeof(uint16_t), count, stdin) != count) return false;
  out.resize(count);
  std::transform(half.begin(), half.end(), out.begin(), halfToFloat);
  return true;
}

float dot(const float* a, const float* b, int n) {
  float sum = 0;
  for (int i = 0; i < n; i++) sum += a[i] * b[i];
  return sum;
}

float gelu(float x) { return 0.5f * x * (1.f + std::erf(x * float(M_SQRT1_2))); }

struct Linear {
  int in, out;
  bool hasBias;
  Vec weight, bias;
  Linear(int in, int out, bool hasBias = true) : in(in), out(out), hasBias(hasBias) {}
  bool load() { return read(weight, size_t(in) * out) && (!hasBias || read(bias, out)); }
  Vec operator()(const Vec& x) const {
    const int rows = int(x.size()) / in;
    Vec y(size_t(rows) * out);
    for (int r = 0; r < rows; r++)
      for (int o = 0; o < out; o++)
        y[r * out + o] = dot(&x[r * in], &weight[o * in], in) + (hasBias ? bias[o] : 0.f);
    return y;
  }
};

struct LayerNorm {
  int dim;
  Vec weight, bias;
  explicit LayerNorm(int dim) : dim(dim) {}
  bool load() { return read(weight, dim) && read(bias, dim); }
  void operator()(Vec& x) const {
    for (size_t row = 0; row < x.size(); row += dim) {
      float mean = 0, variance = 0;
      for (int i = 0; i < dim; i++) mean += x[row + i];
      mean /= dim;
      for (int i = 0; i < dim; i++) variance += (x[row + i] - mean) * (x[row + i] - mean);
      const float scale = 1.f / std::sqrt(variance / dim + 1e-5f);
      for (int i = 0; i < dim; i++) x[row + i] = (x[row + i] - mean) * scale * weight[i] + bias[i];
    }
  }
};

struct RmsNorm {
  Vec weight;
  bool load() { return read(weight, DIM); }
  void operator()(Vec& x) const {
    for (size_t row = 0; row < x.size(); row += DIM) {
      const float scale = 1.f / std::sqrt(dot(&x[row], &x[row], DIM) / DIM + 1.1920929e-7f);
      for (int i = 0; i < DIM; i++) x[row + i] *= scale * weight[i];
    }
  }
};

struct Block {
  Linear qkv{DIM, 3 * DIM, false}, attentionOut{DIM, DIM, false};
  Linear gab1{DIM, GAB_HIDDEN}, gab2{GAB_HIDDEN, HEADS * GAB_GEN};
  LayerNorm gabNorm1{GAB_HIDDEN}, gabNorm2{HEADS * GAB_GEN};
  Linear ff1{DIM, FF}, ff2{FF, DIM};
  RmsNorm norm1, norm2;

  bool load() {
    return qkv.load() && attentionOut.load() && gab1.load() && gabNorm1.load() && gab2.load() &&
           gabNorm2.load() && ff1.load() && ff2.load() && norm1.load() && norm2.load();
  }

  // Which squares should look at which, worked out from the position as a whole
  Vec geometry(const Vec& x) const {
    Vec mean(DIM, 0.f);
    for (int s = 0; s < SQUARES; s++)
      for (int i = 0; i < DIM; i++) mean[i] += x[s * DIM + i] / SQUARES;
    Vec y = gab1(mean);
    for (float& v : y) v = gelu(v);
    gabNorm1(y);
    y = gab2(y);
    for (float& v : y) v = gelu(v);
    gabNorm2(y);
    return y;
  }

  void apply(Vec& x, const Vec& gabShared) const {
    const Vec generated = geometry(x);
    const Vec projected = qkv(x);
    Vec attended(SQUARES * DIM, 0.f);
    for (int h = 0; h < HEADS; h++) {
      const int offset = h * HEAD_DIM;
      for (int from = 0; from < SQUARES; from++) {
        const float* query = &projected[from * 3 * DIM + offset];
        float weights[SQUARES], best = -INFINITY, total = 0;
        for (int to = 0; to < SQUARES; to++) {
          weights[to] = dot(query, &projected[to * 3 * DIM + DIM + offset], HEAD_DIM) / std::sqrt(float(HEAD_DIM)) +
                        dot(&generated[h * GAB_GEN], &gabShared[(from * SQUARES + to) * GAB_GEN], GAB_GEN);
          best = std::max(best, weights[to]);
        }
        for (float& w : weights) total += w = std::exp(w - best);
        float* out = &attended[from * DIM + offset];
        for (int to = 0; to < SQUARES; to++) {
          const float* value = &projected[to * 3 * DIM + 2 * DIM + offset];
          for (int i = 0; i < HEAD_DIM; i++) out[i] += weights[to] / total * value[i];
        }
      }
    }
    add(x, attentionOut(attended));
    norm1(x);

    Vec hidden = ff1(x);
    for (float& v : hidden) v = gelu(v);
    add(x, ff2(hidden));
    norm2(x);
  }

  static void add(Vec& x, const Vec& y) {
    for (size_t i = 0; i < x.size(); i++) x[i] += y[i];
  }
};

struct Model {
  Vec gabShared, eloLow, eloHigh;
  Linear embed{INPUT, DIM};
  std::vector<Block> blocks{BLOCKS};
  LayerNorm norm{DIM};
  Linear moveFrom{DIM, DIM, false}, moveTo{DIM, DIM, false}, promotion{DIM, 4, false};

  bool load() {
    char magic[8];
    if (std::fread(magic, 1, 8, stdin) != 8 || std::memcmp(magic, "MAIA3-5M", 8) != 0) return false;
    if (!read(gabShared, SQUARES * SQUARES * GAB_GEN) || !read(eloLow, ELO_DIM) ||
        !read(eloHigh, ELO_DIM) || !embed.load()) return false;
    for (Block& block : blocks)
      if (!block.load()) return false;
    return norm.load() && moveFrom.load() && moveTo.load() && promotion.load();
  }

  void setElo(Vec& input, int column, float elo) const {
    const float low = std::min(std::max(elo, 0.f), MAX_ELO) / MAX_ELO;
    for (int s = 0; s < SQUARES; s++)
      for (int i = 0; i < ELO_DIM; i++)
        input[s * INPUT + column + i] = low * eloLow[i] + (1.f - low) * eloHigh[i];
  }
};

// The model always sees the board from the side to move, White at the bottom
int squareIndex(const std::string& uci, size_t at, bool black) {
  const int square = (uci[at + 1] - '1') * 8 + (uci[at] - 'a');
  return black ? square ^ 56 : square;
}

bool blackToMove(const std::string& fen) {
  const size_t space = fen.find(' ');
  return space != std::string::npos && fen[space + 1] == 'b';
}

void placePieces(Vec& input, int slot, const std::string& fen) {
  const bool black = blackToMove(fen);
  int rank = 7, file = 0;
  for (char c : fen) {
    if (c == ' ') break;
    if (c == '/') { rank--; file = 0; continue; }
    if (std::isdigit(static_cast<unsigned char>(c))) { file += c - '0'; continue; }
    const size_t piece = PIECES.find(char(std::tolower(static_cast<unsigned char>(c))));
    if (piece == std::string::npos || rank < 0 || file > 7) return;
    const int square = (rank * 8 + file++) ^ (black ? 56 : 0);
    const bool own = bool(std::isupper(static_cast<unsigned char>(c))) != black;
    input[square * INPUT + slot * PLANES + piece + (own ? 0 : 6)] = 1.f;
  }
}

std::string answer(const Model& model, const std::string& request) {
  std::vector<std::string> parts;
  std::stringstream fields(request);
  for (std::string part; std::getline(fields, part, ';');) parts.push_back(part);
  if (parts.size() < 3) return "";

  float ownElo = 0, opponentElo = 0;
  std::stringstream(parts[0]) >> ownElo >> opponentElo;
  std::vector<std::string> moves;
  std::stringstream moveList(parts[1]);
  for (std::string move; moveList >> move;)
    if (move.size() >= 4) moves.push_back(move);

  Vec input(SQUARES * INPUT, 0.f);
  const int positions = int(parts.size()) - 2;
  for (int slot = 0; slot < HISTORY; slot++) {
    // A short history is filled up with its oldest position
    const int position = std::max(0, positions - HISTORY + slot);
    placePieces(input, slot, parts[2 + position]);
  }
  model.setElo(input, PLANES * HISTORY, ownElo);
  model.setElo(input, PLANES * HISTORY + ELO_DIM, opponentElo);

  Vec x = model.embed(input);
  for (const Block& block : model.blocks) block.apply(x, model.gabShared);
  model.norm(x);
  const Vec from = model.moveFrom(x), to = model.moveTo(x), promotion = model.promotion(to);

  const bool black = blackToMove(parts.back());
  const float scale = std::sqrt(float(DIM));
  Vec scores;
  float best = -INFINITY, total = 0;
  for (const std::string& move : moves) {
    const int origin = squareIndex(move, 0, black), target = squareIndex(move, 2, black);
    float score = dot(&from[origin * DIM], &to[target * DIM], DIM) / scale;
    if (move.size() > 4) score += promotion[target * 4 + PROMOTIONS.find(move[4])] * scale;
    scores.push_back(score);
    best = std::max(best, score);
  }
  for (float& score : scores) total += score = std::exp(score - best);

  std::ostringstream out;
  for (size_t i = 0; i < moves.size(); i++) out << (i ? " " : "") << moves[i] << ' ' << scores[i] / total;
  return out.str();
}

}  // namespace

int main() {
  Model model;
  if (!model.load()) {
    std::cerr << "maia: could not read the model" << std::endl;
    return 1;
  }
  // The app going away closes stdin, which ends this loop
  for (std::string line; std::getline(std::cin, line);) std::cout << answer(model, line) << std::endl;
}
