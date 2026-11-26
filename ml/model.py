"""PyTorch network shared by NSL-KDD training and inference."""

import torch.nn as nn

if __package__:
    from .nsl_kdd import CLASS_NAMES, DROPOUT, HIDDEN1, HIDDEN2
else:
    from nsl_kdd import CLASS_NAMES, DROPOUT, HIDDEN1, HIDDEN2


class NSLKDDClassifier(nn.Module):
    def __init__(self, input_dim, num_classes=len(CLASS_NAMES)):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(input_dim, HIDDEN1),
            nn.ReLU(),
            nn.Dropout(DROPOUT),
            nn.Linear(HIDDEN1, HIDDEN2),
            nn.ReLU(),
            nn.Dropout(DROPOUT),
            nn.Linear(HIDDEN2, num_classes),
        )

    def forward(self, features):
        return self.net(features)
