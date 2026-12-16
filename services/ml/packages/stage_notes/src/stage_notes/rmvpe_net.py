"""RMVPE's network (Wei et al., Interspeech 2023): a deep U-Net over a log-mel spectrogram, a BiGRU
and 360 pitch bins of 20 cents. Layer names follow the community checkpoint `rmvpe.pt`
(lj1995/VoiceConversionWebUI, MIT), so its state dict loads as it is; the layout is that of the
RVC project's `infer/rmvpe.py` (MIT), cut down to inference.
"""

from __future__ import annotations

import torch
from torch import Tensor, nn

MELS = 128
BINS = 360


class ConvBlockRes(nn.Module):
    def __init__(self, inp: int, out: int) -> None:
        super().__init__()
        self.conv = nn.Sequential(
            nn.Conv2d(inp, out, 3, padding=1, bias=False),
            nn.BatchNorm2d(out, momentum=0.01),
            nn.ReLU(),
            nn.Conv2d(out, out, 3, padding=1, bias=False),
            nn.BatchNorm2d(out, momentum=0.01),
            nn.ReLU(),
        )
        self.shortcut: nn.Module | None = nn.Conv2d(inp, out, 1) if inp != out else None

    def forward(self, x: Tensor) -> Tensor:
        return self.conv(x) + (x if self.shortcut is None else self.shortcut(x))


class ResEncoderBlock(nn.Module):
    def __init__(self, inp: int, out: int, pool: bool, blocks: int) -> None:
        super().__init__()
        self.conv = nn.ModuleList(
            [ConvBlockRes(inp, out), *(ConvBlockRes(out, out) for _ in range(blocks - 1))]
        )
        self.pool: nn.Module | None = nn.AvgPool2d(2) if pool else None

    def forward(self, x: Tensor) -> tuple[Tensor, Tensor]:
        for conv in self.conv:
            x = conv(x)
        return x, (x if self.pool is None else self.pool(x))


class Encoder(nn.Module):
    def __init__(self, layers: int, blocks: int, channels: int) -> None:
        super().__init__()
        self.bn = nn.BatchNorm2d(1, momentum=0.01)
        self.layers = nn.ModuleList()
        inp = 1
        for _ in range(layers):
            self.layers.append(ResEncoderBlock(inp, channels, True, blocks))
            inp, channels = channels, channels * 2
        self.out_channels = channels

    def forward(self, x: Tensor) -> tuple[Tensor, list[Tensor]]:
        skips: list[Tensor] = []
        x = self.bn(x)
        for layer in self.layers:
            skip, x = layer(x)
            skips.append(skip)
        return x, skips


class Intermediate(nn.Module):
    def __init__(self, inp: int, out: int, layers: int, blocks: int) -> None:
        super().__init__()
        self.layers = nn.ModuleList(
            [
                ResEncoderBlock(inp, out, False, blocks),
                *(ResEncoderBlock(out, out, False, blocks) for _ in range(layers - 1)),
            ]
        )

    def forward(self, x: Tensor) -> Tensor:
        for layer in self.layers:
            x, _ = layer(x)
        return x


class ResDecoderBlock(nn.Module):
    def __init__(self, inp: int, out: int, blocks: int) -> None:
        super().__init__()
        self.conv1 = nn.Sequential(
            nn.ConvTranspose2d(inp, out, 3, stride=2, padding=1, output_padding=1, bias=False),
            nn.BatchNorm2d(out, momentum=0.01),
            nn.ReLU(),
        )
        self.conv2 = nn.ModuleList(
            [ConvBlockRes(out * 2, out), *(ConvBlockRes(out, out) for _ in range(blocks - 1))]
        )

    def forward(self, x: Tensor, skip: Tensor) -> Tensor:
        x = torch.cat((self.conv1(x), skip), dim=1)
        for conv in self.conv2:
            x = conv(x)
        return x


class Decoder(nn.Module):
    def __init__(self, inp: int, layers: int, blocks: int) -> None:
        super().__init__()
        self.layers = nn.ModuleList()
        for _ in range(layers):
            self.layers.append(ResDecoderBlock(inp, inp // 2, blocks))
            inp //= 2

    def forward(self, x: Tensor, skips: list[Tensor]) -> Tensor:
        for i, layer in enumerate(self.layers):
            x = layer(x, skips[-1 - i])
        return x


class DeepUnet(nn.Module):
    def __init__(self, blocks: int, layers: int, inter: int, channels: int) -> None:
        super().__init__()
        self.encoder = Encoder(layers, blocks, channels)
        top = self.encoder.out_channels
        self.intermediate = Intermediate(top // 2, top, inter, blocks)
        self.decoder = Decoder(top, layers, blocks)

    def forward(self, x: Tensor) -> Tensor:
        x, skips = self.encoder(x)
        return self.decoder(self.intermediate(x), skips)


class BiGRU(nn.Module):
    def __init__(self, inp: int, hidden: int, layers: int) -> None:
        super().__init__()
        self.gru = nn.GRU(inp, hidden, num_layers=layers, batch_first=True, bidirectional=True)

    def forward(self, x: Tensor) -> Tensor:
        return self.gru(x)[0]


class E2E(nn.Module):
    """(batch, 128 mels, frames) → (batch, frames, 360) pitch salience in 0..1. The frame count
    must be a multiple of 32 (five halvings)."""

    def __init__(self, blocks: int = 4, gru: int = 1, layers: int = 5, inter: int = 4) -> None:
        super().__init__()
        self.unet = DeepUnet(blocks, layers, inter, 16)
        self.cnn = nn.Conv2d(16, 3, 3, padding=1)
        self.fc = nn.Sequential(
            BiGRU(3 * MELS, 256, gru), nn.Linear(512, BINS), nn.Dropout(0.25), nn.Sigmoid()
        )

    def forward(self, mel: Tensor) -> Tensor:
        x = mel.transpose(-1, -2).unsqueeze(1)
        x = self.cnn(self.unet(x)).transpose(1, 2).flatten(-2)
        return self.fc(x)
