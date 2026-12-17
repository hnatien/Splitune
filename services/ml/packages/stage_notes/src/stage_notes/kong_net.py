"""The onset/offset-regression CRNN of Kong et al. (2020, "High-resolution Piano Transcription
with Pedals by Regressing Onsets and Offsets Times"), as piano_transcription_inference's
`Regress_onset_offset_frame_velocity_CRNN` (MIT) builds it; parameter names match its state dict.
The front end (STFT as two fixed convolutions, mel matrix) is read from the checkpoint too, so no
filter is recomputed here. Imported only in the torch island."""

from __future__ import annotations

import torch
from torch import nn
from torch.nn import functional

RATE = 16000
FPS = 100
WINDOW = 2048
MEL_BINS = 229
KEYS = 88
LOWEST = 21  # MIDI pitch of key 0 (A0)
MOMENTUM = 0.01


class ConvBlock(nn.Module):
    def __init__(self, channels_in: int, channels: int) -> None:
        super().__init__()
        self.conv1 = nn.Conv2d(channels_in, channels, 3, padding=1, bias=False)
        self.conv2 = nn.Conv2d(channels, channels, 3, padding=1, bias=False)
        self.bn1 = nn.BatchNorm2d(channels, momentum=MOMENTUM)
        self.bn2 = nn.BatchNorm2d(channels, momentum=MOMENTUM)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = functional.relu(self.bn1(self.conv1(x)))
        x = functional.relu(self.bn2(self.conv2(x)))
        return functional.avg_pool2d(x, kernel_size=(1, 2))


class Acoustic(nn.Module):
    """[batch, 1, frames, mel] → [batch, frames, keys] in 0..1."""

    def __init__(self) -> None:
        super().__init__()
        self.conv_block1 = ConvBlock(1, 48)
        self.conv_block2 = ConvBlock(48, 64)
        self.conv_block3 = ConvBlock(64, 96)
        self.conv_block4 = ConvBlock(96, 128)
        self.fc5 = nn.Linear(128 * (MEL_BINS // 16), 768, bias=False)
        self.bn5 = nn.BatchNorm1d(768, momentum=MOMENTUM)
        self.gru = nn.GRU(768, 256, num_layers=2, batch_first=True, bidirectional=True)
        self.fc = nn.Linear(512, KEYS)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        for block in (self.conv_block1, self.conv_block2, self.conv_block3, self.conv_block4):
            x = block(x)
        x = x.transpose(1, 2).flatten(2)
        x = functional.relu(self.bn5(self.fc5(x).transpose(1, 2)).transpose(1, 2))
        x, _ = self.gru(x)
        return torch.sigmoid(self.fc(x))


class Stft(nn.Module):
    def __init__(self) -> None:
        super().__init__()
        bins = WINDOW // 2 + 1
        self.conv_real = nn.Conv1d(1, bins, WINDOW, stride=RATE // FPS, bias=False)
        self.conv_imag = nn.Conv1d(1, bins, WINDOW, stride=RATE // FPS, bias=False)

    def forward(self, audio: torch.Tensor) -> torch.Tensor:
        """[batch, samples] → power spectrogram [batch, frames, bins] (centred, reflect pad)."""
        x = functional.pad(audio[:, None, :], (WINDOW // 2, WINDOW // 2), mode="reflect")
        return (self.conv_real(x) ** 2 + self.conv_imag(x) ** 2).transpose(1, 2)


class Spectrogram(nn.Module):
    def __init__(self) -> None:
        super().__init__()
        self.stft = Stft()


class LogMel(nn.Module):
    def __init__(self) -> None:
        super().__init__()
        self.melW = nn.Parameter(torch.zeros(WINDOW // 2 + 1, MEL_BINS), requires_grad=False)

    def forward(self, power: torch.Tensor) -> torch.Tensor:
        return 10.0 * torch.log10(torch.clamp(power @ self.melW, min=1e-10))


class NoteCRNN(nn.Module):
    def __init__(self) -> None:
        super().__init__()
        self.spectrogram_extractor = Spectrogram()
        self.logmel_extractor = LogMel()
        self.bn0 = nn.BatchNorm2d(MEL_BINS, momentum=MOMENTUM)
        self.frame_model = Acoustic()
        self.reg_onset_model = Acoustic()
        self.reg_offset_model = Acoustic()
        self.velocity_model = Acoustic()
        self.reg_onset_gru = nn.GRU(KEYS * 2, 256, batch_first=True, bidirectional=True)
        self.reg_onset_fc = nn.Linear(512, KEYS)
        self.frame_gru = nn.GRU(KEYS * 3, 256, batch_first=True, bidirectional=True)
        self.frame_fc = nn.Linear(512, KEYS)

    def forward(self, audio: torch.Tensor) -> torch.Tensor:
        """[batch, samples] at 16 kHz → [batch, frames, 4, keys]: onset regression, offset
        regression, frame activity, velocity."""
        x = self.logmel_extractor(self.spectrogram_extractor.stft(audio))[:, None]
        x = self.bn0(x.transpose(1, 3)).transpose(1, 3)
        frame = self.frame_model(x)
        onset = self.reg_onset_model(x)
        offset = self.reg_offset_model(x)
        velocity = self.velocity_model(x)
        y, _ = self.reg_onset_gru(torch.cat((onset, onset**0.5 * velocity), dim=2))
        onset = torch.sigmoid(self.reg_onset_fc(y))
        y, _ = self.frame_gru(torch.cat((frame, onset, offset), dim=2))
        frame = torch.sigmoid(self.frame_fc(y))
        return torch.stack((onset, offset, frame, velocity), dim=2)
